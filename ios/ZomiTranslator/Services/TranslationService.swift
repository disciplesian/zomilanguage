import Foundation

nonisolated struct StreamResult {
    let ok: Bool
    let text: String
    let model: String?
    let error: String?
    let confidence: Int
}

nonisolated enum TranslationEvent {
    case start(model: String)
    case delta(text: String)
    /// Emitted when a transient network failure triggers an automatic retry —
    /// the UI shows a "Connecting..." indicator while this is in flight.
    case connecting
    case done(text: String, model: String, confidence: Int, alternatives: [String], info: ResultInfo)
    /// Guest daily allowance after this request (wordsUsed < 0 = free dictionary answer).
    case usage(wordsUsed: Int, wordLimit: Int, signedIn: Bool)
    case failure(message: String)
}

/// Where a translation came from, as the shared engine reports it.
nonisolated enum ResultSource: String, Sendable {
    /// Verified dictionary or phrasebook (including an admin correction).
    case verified
    /// Written by the AI, guided by the verified words it contains.
    case ai
    /// Saved on this device, shown while offline.
    case offline

    /// Maps the server's `source` field (and older model names) to a badge.
    static func from(source: String?, model: String) -> ResultSource {
        switch source {
        case "verified", "correction": return .verified
        case "memory", "ai": return .ai
        default: break
        }
        let lower = model.lowercased()
        if lower.contains("verified") || lower.contains("dictionary") || lower.contains("correction") || lower.contains("phrase") {
            return .verified
        }
        if lower.contains("offline") { return .offline }
        return .ai
    }
}

/// How much of a sentence the verified dictionary covered.
nonisolated struct Coverage: Sendable, Equatable {
    let total: Int
    let verified: Int
    /// Words the dictionary does not have yet (up to 20).
    let missing: [String]
}

/// Extra facts sent with a finished translation.
nonisolated struct ResultInfo: Sendable {
    let source: ResultSource
    let coverage: Coverage?
    /// The Zomi check could not confirm this answer ("needs_review").
    var needsReview: Bool = false

    static func parse(_ json: [String: Any], model: String) -> ResultInfo {
        var coverage: Coverage?
        if let raw = json["coverage"] as? [String: Any],
           let total = raw["total"] as? Int, total > 0 {
            let verified = (raw["verified"] as? Int) ?? 0
            let missing = ((raw["missing"] as? [Any]) ?? []).compactMap { $0 as? String }
            coverage = Coverage(total: total, verified: min(verified, total), missing: missing)
        }
        return ResultInfo(
            source: ResultSource.from(source: json["source"] as? String, model: model),
            coverage: coverage,
            needsReview: (json["review"] as? String) == "needs_review"
        )
    }
}

/// One AI-generated example sentence pair for a dictionary entry.
nonisolated struct EntryExample: Codable, Sendable {
    let english: String
    let zomi: String
}

/// Streams translations token-by-token from the shared Rork backend SSE endpoint
/// (POST /api/translate/stream), with a Rork toolkit fallback. Mirrors the Expo
/// useStreamingTranslation hook + client fallback.
nonisolated final class TranslationService: Sendable {
    static let shared = TranslationService()

    /// The signed-in session's access token (saved by AuthManager), when it
    /// has not expired. AuthManager refreshes it on app open and before sync.
    static func currentAccessToken() -> String? {
        guard let token = KeychainHelper.get("sb_access_token") else { return nil }
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var payload = String(parts[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while payload.count % 4 != 0 { payload += "=" }
        guard let data = Data(base64Encoded: payload),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let exp = json["exp"] as? Double else { return nil }
        return exp > Date().timeIntervalSince1970 + 30 ? token : nil
    }

    private var baseURL: String {
        let url = (Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL)
        if !url.isEmpty {
            return url.hasSuffix("/") ? String(url.dropLast()) : url
        }
        return "https://zomilanguage-backend.rork.app"
    }

    /// Stable per-device identifier for the free tier: guests get a daily
    /// allowance of AI words; dictionary words are always free.
    var anonymousId: String {
        if let existing = KeychainHelper.get("anonymous_id") {
            return existing
        }
        let created = UUID().uuidString
        KeychainHelper.set("anonymous_id", value: created)
        return created
    }

    /// Normalizes the "alternatives" payload from the done event: at most 2
    /// unique, non-empty strings that differ from the primary translation.
    private static func normalizeAlternatives(_ raw: Any?, primary: String) -> [String] {
        guard let list = raw as? [Any] else { return [] }
        var out: [String] = []
        for item in list {
            guard let value = (item as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !value.isEmpty, value != primary, !out.contains(value) else { continue }
            out.append(value)
            if out.count == 2 { break }
        }
        return out
    }

    /// Streams a translation. Emits events as they arrive; the stream finishes
    /// after a `.done` or `.failure` event. A transient connection failure is
    /// retried once, quickly, with a `.connecting` event so the UI can show a
    /// "Connecting..." indicator.
    func stream(
        text: String,
        sourceLanguage: String,
        targetLanguage: String,
        extraGlossary: [String: String]
    ) -> AsyncStream<TranslationEvent> {
        AsyncStream { continuation in
            let task = Task {
                // Free tier: signed-in users are unlimited; guests draw down a
                // daily allowance tracked by an anonymous device ID.
                let accessToken = Self.currentAccessToken()
                let guestId = anonymousId
                guard let url = URL(string: "\(baseURL)/api/translate/stream") else {
                    continuation.yield(.failure(message: "invalid_url"))
                    continuation.finish()
                    return
                }
                var request = URLRequest(url: url)
                request.httpMethod = "POST"
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                request.setValue(guestId, forHTTPHeaderField: "X-Anonymous-Id")
                if let accessToken {
                    request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
                }
                request.timeoutInterval = 45

                let body: [String: Any] = [
                    "text": text,
                    "sourceLanguage": sourceLanguage,
                    "targetLanguage": targetLanguage,
                    "anonymousId": guestId,
                ]
                request.httpBody = try? JSONSerialization.data(withJSONObject: body)

                let maxRetries = 1
                var attempt = 0

                streamLoop: while true {
                    do {
                        let (bytes, response) = try await URLSession.shared.bytes(for: request)
                        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
                            let code = (response as? HTTPURLResponse)?.statusCode ?? -1
                            // Read the JSON error body: the server explains free-tier,
                            // speed-limit and length-limit answers with an error code.
                            var errorCode: String?
                            if code >= 400 {
                                var raw = ""
                                for try await line in bytes.lines {
                                    raw += line
                                    if raw.count > 512 { break }
                                }
                                errorCode = ((try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any])?["error"] as? String
                            }
                            if let errorCode, ["word_limit_reached", "rate_limited", "text_too_long", "invalid_text", "dictionary_only", "blocked"].contains(errorCode) {
                                continuation.yield(.failure(message: errorCode))
                                break streamLoop
                            }
                            if code == 401 {
                                continuation.yield(.failure(message: errorCode ?? "session_expired"))
                                break streamLoop
                            }
                            // Transient 5xx: retry with backoff before failing.
                            if attempt < maxRetries, code >= 500 {
                                attempt += 1
                                continuation.yield(.connecting)
                                try? await Task.sleep(for: .milliseconds(400 << (attempt - 1)))
                                continue streamLoop
                            }
                            continuation.yield(.failure(message: "HTTP \(code)"))
                            break streamLoop
                        }

                        var accumulated = ""
                        var model = ""
                        var confidence = 0
                        var alternatives: [String] = []
                        var info = ResultInfo(source: .ai, coverage: nil)
                        var currentEvent = "message"
                        var sawDone = false
                        var shouldStop = false

                        for try await line in bytes.lines {
                            if Task.isCancelled { break }
                            if line.hasPrefix("event:") {
                                currentEvent = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
                            } else if line.hasPrefix("data:") {
                                let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                                guard let data = payload.data(using: .utf8),
                                      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
                                else { continue }

                                switch currentEvent {
                                case "start":
                                    if let m = json["model"] as? String {
                                        model = m
                                        continuation.yield(.start(model: m))
                                    }
                                case "delta":
                                    if let piece = json["text"] as? String {
                                        accumulated += piece
                                        continuation.yield(.delta(text: piece))
                                    }
                                case "confidence":
                                    if let c = json["confidence"] as? Int { confidence = c }
                                case "usage":
                                    let used = (json["wordsUsed"] as? Int) ?? 0
                                    let limit = (json["wordLimit"] as? Int) ?? 0
                                    let authed = (json["authed"] as? Bool) ?? false
                                    continuation.yield(.usage(wordsUsed: used, wordLimit: limit, signedIn: authed))
                                case "done":
                                    let full = (json["text"] as? String) ?? accumulated
                                    let m = (json["model"] as? String) ?? model
                                    if let c = json["confidence"] as? Int, c > 0 { confidence = c }
                                    alternatives = Self.normalizeAlternatives(json["alternatives"], primary: full)
                                    info = ResultInfo.parse(json, model: m)
                                    sawDone = true
                                    continuation.yield(.done(text: full, model: m, confidence: confidence > 0 ? confidence : 95, alternatives: alternatives, info: info))
                                    // The usage event follows "done"; the server closes the stream right after.
                                case "error":
                                    let message = (json["code"] as? String) ?? (json["message"] as? String) ?? "stream_error"
                                    sawDone = true
                                    shouldStop = true
                                    continuation.yield(.failure(message: message))
                                default:
                                    break
                                }
                            }
                            if shouldStop { break }
                        }

                        if !sawDone {
                            if accumulated.isEmpty {
                                // Server closed with nothing streamed — usually a
                                // transient blip, so retry before giving up.
                                if attempt < maxRetries {
                                    attempt += 1
                                    continuation.yield(.connecting)
                                    try? await Task.sleep(for: .milliseconds(300))
                                    continue streamLoop
                                }
                                continuation.yield(.failure(message: "no_data"))
                            } else {
                                continuation.yield(.done(text: accumulated, model: model, confidence: confidence > 0 ? confidence : 90, alternatives: alternatives, info: ResultInfo(source: ResultSource.from(source: nil, model: model), coverage: nil)))
                            }
                        }
                        break streamLoop
                    } catch is CancellationError {
                        continuation.yield(.failure(message: "cancelled"))
                        break streamLoop
                    } catch {
                        // Network-level failure — retry before surfacing an error.
                        if attempt < maxRetries {
                            attempt += 1
                            continuation.yield(.connecting)
                            try? await Task.sleep(for: .milliseconds(500))
                            continue streamLoop
                        }
                        continuation.yield(.failure(message: error.localizedDescription))
                        break streamLoop
                    }
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    /// Fetches two AI-generated example sentences for a verified dictionary
    /// entry (POST /api/dictionary/examples). Returns [] when unavailable.
    func fetchEntryExamples(english: String, zomi: String, pos: String) async -> [EntryExample] {
        guard let url = URL(string: "\(baseURL)/api/dictionary/examples") else { return [] }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(anonymousId, forHTTPHeaderField: "X-Anonymous-Id")
        if let accessToken = Self.currentAccessToken() {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }
        request.timeoutInterval = 45
        let body: [String: Any] = ["english": english, "zomi": zomi, "pos": pos, "anonymousId": anonymousId]
        guard let data = try? JSONSerialization.data(withJSONObject: body) else { return [] }
        request.httpBody = data
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { return [] }
            struct ExamplesResponse: Codable {
                let examples: [EntryExample]
            }
            return (try? JSONDecoder().decode(ExamplesResponse.self, from: data))?.examples ?? []
        } catch {
            return []
        }
    }
}
