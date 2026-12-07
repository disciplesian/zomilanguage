import Foundation

/// Report a translation or suggest a word. Uses the same server routes as the
/// other apps (/api/reports, /api/suggestions), so everything lands in the one
/// moderation queue where an editor approves it before anything changes.
nonisolated struct MySubmission: Codable, Sendable, Identifiable, Hashable {
    let kind: String
    let id: String
    let title: String
    let detail: String?
    let status: String
    let createdAt: String
    let updatedAt: String?
    let reply: String?
    let repliedAt: String?
}

nonisolated struct MySubmissionsResponse: Codable, Sendable {
    let items: [MySubmission]
}

/// A message staff post from the admin console, shown as a banner.
nonisolated struct Announcement: Codable, Sendable, Identifiable, Hashable {
    let id: String
    let title: String
    let body: String
}

nonisolated struct AnnouncementsResponse: Codable, Sendable {
    let announcements: [Announcement]
}

nonisolated enum CommunityService {
    enum SendError: LocalizedError {
        case failed(String)
        var errorDescription: String? {
            if case .failed(let message) = self { return message }
            return nil
        }
    }

    private static var baseURL: String {
        let url = Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL
        if !url.isEmpty { return url.hasSuffix("/") ? String(url.dropLast()) : url }
        return "https://zomilanguage-backend.rork.app"
    }

    /// "Better translation: X\nnote", the format the admin console reads.
    static func composeReason(better: String, note: String) -> String {
        let b = better.trimmingCharacters(in: .whitespacesAndNewlines)
        let n = note.trimmingCharacters(in: .whitespacesAndNewlines)
        var parts: [String] = []
        if !b.isEmpty { parts.append("Better translation: \(b)") }
        if !n.isEmpty { parts.append(n) }
        return String(parts.joined(separator: "\n").prefix(500))
    }

    static func report(sourceText: String, translatedText: String, sourceLang: String, targetLang: String, reason: String) async throws {
        var body: [String: Any] = [
            "sourceText": String(sourceText.prefix(2000)),
            "translatedText": String(translatedText.prefix(2000)),
            "sourceLang": sourceLang,
            "targetLang": targetLang,
        ]
        if !reason.isEmpty { body["reason"] = reason }
        try await post("/api/reports", body: body)
    }

    static func suggestWord(zomi: String, english: String, example: String?) async throws {
        var body: [String: Any] = ["zomi": zomi, "english": english]
        if let example, !example.isEmpty { body["example"] = example }
        try await post("/api/suggestions", body: body)
    }

    /// Built-in contact form: saved to the support inbox, then emailed to support.
    static func contact(
        topic: String,
        name: String,
        email: String,
        message: String,
        trap: String,
        sourceText: String?,
        translatedText: String?,
        deviceInfo: String,
        appVersion: String
    ) async throws {
        var body: [String: Any] = [
            "topic": topic,
            "name": String(name.prefix(120)),
            "email": String(email.prefix(200)),
            "message": String(message.prefix(4000)),
            "website": trap,
            "deviceInfo": deviceInfo,
            "appVersion": appVersion,
            "anonymousId": TranslationService.shared.anonymousId,
        ]
        if let sourceText, !sourceText.isEmpty { body["sourceText"] = String(sourceText.prefix(1000)) }
        if let translatedText, !translatedText.isEmpty { body["translatedText"] = String(translatedText.prefix(1000)) }
        try await post("/api/contact", body: body)
    }

    /// Live announcements for iPhone. Never throws; an empty list on any failure.
    static func announcements() async -> [Announcement] {
        guard let url = URL(string: baseURL + "/api/announcements?platform=ios") else { return [] }
        var request = URLRequest(url: url)
        request.timeoutInterval = 15
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status),
              let decoded = try? JSONDecoder().decode(AnnouncementsResponse.self, from: data)
        else { return [] }
        return decoded.announcements.filter { !$0.id.isEmpty && !$0.title.isEmpty }
    }

    /// The caller's own messages, reports and suggestions, with any staff reply.
    static func mySubmissions() async throws -> [MySubmission] {
        let anonymousId = TranslationService.shared.anonymousId
        guard let url = URL(string: baseURL + "/api/my-submissions?anonymousId=" + anonymousId) else { return [] }
        var request = URLRequest(url: url)
        request.timeoutInterval = 20
        request.setValue(anonymousId, forHTTPHeaderField: "X-Anonymous-Id")
        if let token = TranslationService.currentAccessToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else { throw SendError.failed(L("Could not load your messages.")) }
        return (try? JSONDecoder().decode(MySubmissionsResponse.self, from: data))?.items ?? []
    }

    private static func post(_ path: String, body: [String: Any]) async throws {
        guard let url = URL(string: baseURL + path) else { throw SendError.failed(L("Could not send. Please try again.")) }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(TranslationService.shared.anonymousId, forHTTPHeaderField: "X-Anonymous-Id")
        if let token = TranslationService.currentAccessToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let code = ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any])?["error"] as? String
            switch code {
            case "rate_limited", "TOO_MANY_REQUESTS":
                throw SendError.failed(L("You've sent a lot just now. Please try again in a few minutes."))
            case "blocked":
                throw SendError.failed(L("Sending isn't available on this device right now."))
            case "duplicate":
                throw SendError.failed(L("You already sent this message. We'll reply soon."))
            case "too_many_links":
                throw SendError.failed(L("Please include no more than two links."))
            case "invalid_email":
                throw SendError.failed(L("Please enter a valid email address."))
            case "missing_value":
                throw SendError.failed(L("Please write a short message."))
            default:
                throw SendError.failed(L("Could not send. Please try again."))
            }
        }
    }
}
