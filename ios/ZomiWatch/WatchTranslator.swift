import Foundation

/// Where a result came from, as the shared engine reports it.
nonisolated enum ResultSource: String, Sendable {
    case verified
    case ai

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
        return .ai
    }
}

nonisolated struct ServerTranslation: Sendable {
    let text: String
    let source: ResultSource
    /// Verified words in the sentence, and how many words it has.
    let verifiedWords: Int?
    let totalWords: Int?
}

nonisolated enum WatchTranslatorError: Error, Sendable {
    case code(String)
    case offline
}

/// Sends sentences and unknown words to the same server engine as the iPhone
/// app (POST /api/translate/stream), which checks admin corrections, verified
/// phrases and verified words before any AI. The watch is a guest device with
/// its own daily allowance.
nonisolated enum WatchTranslator {
    static let baseURL = "https://zomilanguage-backend.rork.app"

    static var anonymousId: String {
        let key = "anonymous_id"
        if let existing = UserDefaults.standard.string(forKey: key) { return existing }
        let created = "watch-" + UUID().uuidString
        UserDefaults.standard.set(created, forKey: key)
        return created
    }

    static func translate(_ text: String, zomiToEnglish: Bool) async throws -> ServerTranslation {
        guard let url = URL(string: "\(baseURL)/api/translate/stream") else { throw WatchTranslatorError.code("invalid_url") }
        let guestId = anonymousId
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.setValue(guestId, forHTTPHeaderField: "X-Anonymous-Id")
        request.timeoutInterval = 40
        let body: [String: Any] = [
            "text": text,
            "sourceLanguage": zomiToEnglish ? "zomi" : "english",
            "targetLanguage": zomiToEnglish ? "english" : "zomi",
            "anonymousId": guestId,
        ]
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)

        let bytes: URLSession.AsyncBytes
        let response: URLResponse
        do {
            (bytes, response) = try await URLSession.shared.bytes(for: request)
        } catch {
            throw WatchTranslatorError.offline
        }
        guard let http = response as? HTTPURLResponse else { throw WatchTranslatorError.offline }
        if http.statusCode != 200 {
            var raw = ""
            for try await line in bytes.lines {
                raw += line
                if raw.count > 512 { break }
            }
            let code = ((try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any])?["error"] as? String
            throw WatchTranslatorError.code(code ?? "http_\(http.statusCode)")
        }

        var accumulated = ""
        var model = ""
        var event = "message"
        for try await line in bytes.lines {
            if line.hasPrefix("event:") {
                event = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
                continue
            }
            guard line.hasPrefix("data:") else { continue }
            let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
            guard let json = (try? JSONSerialization.jsonObject(with: Data(payload.utf8))) as? [String: Any] else { continue }
            switch event {
            case "start":
                model = (json["model"] as? String) ?? model
            case "delta":
                accumulated += (json["text"] as? String) ?? ""
            case "done":
                let full = (json["text"] as? String) ?? accumulated
                let m = (json["model"] as? String) ?? model
                let coverage = json["coverage"] as? [String: Any]
                return ServerTranslation(
                    text: full.trimmingCharacters(in: .whitespacesAndNewlines),
                    source: ResultSource.from(source: json["source"] as? String, model: m),
                    verifiedWords: coverage?["verified"] as? Int,
                    totalWords: coverage?["total"] as? Int
                )
            case "error":
                throw WatchTranslatorError.code((json["code"] as? String) ?? (json["message"] as? String) ?? "stream_error")
            default:
                break
            }
        }
        let trimmed = accumulated.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw WatchTranslatorError.code("no_data") }
        return ServerTranslation(text: trimmed, source: ResultSource.from(source: nil, model: model), verifiedWords: nil, totalWords: nil)
    }

    static func message(for error: Error) -> String {
        switch error {
        case WatchTranslatorError.offline:
            return L("No connection. Dictionary words still work offline.")
        case WatchTranslatorError.code(let code):
            switch code {
            case "word_limit_reached":
                return L("Free today: you've used your words. Sign in for unlimited translation.")
            case "rate_limited":
                return L("You've tried a lot just now. Please wait a minute.")
            case "blocked":
                return L("This device can't use translation right now.")
            case "text_too_long":
                return L("That's too long for the watch. Use the iPhone app.")
            default:
                return L("That didn't work. Please try again.")
            }
        default:
            return L("That didn't work. Please try again.")
        }
    }
}
