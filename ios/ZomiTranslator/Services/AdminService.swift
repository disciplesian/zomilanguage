import Foundation

/// The admin console's server calls. The same routes power the website and
/// Android consoles; the server re-checks every permission and records each
/// change in the audit log, so this layer only sends and reads.
nonisolated enum AdminService {
    enum AdminError: LocalizedError {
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

    // MARK: - Types

    nonisolated struct AdminProfile: Codable, Sendable, Hashable {
        let userId: String
        let email: String?
        let name: String?
        let role: String
        let verified: Bool?
        let translationCount: Int?
        let joinedAt: String?
    }

    nonisolated struct SuggestionRow: Codable, Sendable, Identifiable, Hashable {
        let id: String
        let zomi: String
        let english: String
        let example: String?
        let partOfSpeech: String?
        let by: String
        let createdAt: String
    }

    nonisolated struct FeedbackRow: Codable, Sendable, Identifiable, Hashable {
        let id: String
        let type: String?
        let title: String
        let content: String
        let status: String
        let staffNote: String?
        let appVersion: String?
        let deviceInfo: String?
        let email: String?
        let name: String?
        let createdAt: String
        let reply: String?
        let repliedAt: String?
        let emailed: Bool?
    }

    nonisolated struct ReportRow: Codable, Sendable, Identifiable, Hashable {
        let id: String
        let sourceText: String
        let translatedText: String
        let sourceLang: String
        let targetLang: String
        let reason: String
        let signedIn: Bool?
        let createdAt: String
    }

    nonisolated struct ModerationCounts: Codable, Sendable, Hashable {
        var suggestions: Int?
        var feedback: Int?
        var reports: Int?
    }

    nonisolated struct ModerationData: Codable, Sendable, Hashable {
        let counts: ModerationCounts?
        let suggestions: [SuggestionRow]?
        let feedback: [FeedbackRow]?
        let reports: [ReportRow]?
    }

    nonisolated struct Announcement: Codable, Sendable, Identifiable, Hashable {
        let id: String
        let title: String
        let body: String
        let platform: String
        let startsAt: String?
        let endsAt: String?
    }

    nonisolated struct MissingWordRow: Codable, Sendable, Identifiable, Hashable {
        let word: String
        let source: String
        let hits: Int?
        let firstSeen: String?
        let lastSeen: String?
        var id: String { source + ":" + word }
    }

    nonisolated struct VerifiedAnswers: Codable, Sendable, Hashable {
        var correction: Int?
        var verified: Int?
        var memory: Int?
        var ai: Int?
    }

    nonisolated struct VerifiedCoverage: Codable, Sendable, Hashable {
        var answers: VerifiedAnswers?
        var missing: [MissingWordRow]?
        var corrections: Int?
    }

    /// Who can see and do what. The server re-checks everything.
    nonisolated static func capabilities(for role: String) -> Set<String> {
        switch role {
        case "superadmin": return ["view", "content", "moderate", "manage", "super"]
        case "admin": return ["view", "content", "moderate", "manage"]
        case "editor": return ["view", "content"]
        case "moderator": return ["view", "moderate"]
        case "viewer": return ["view"]
        default: return []
        }
    }

    // MARK: - Requests

    static func profile() async throws -> AdminProfile {
        try await get("/api/portal/me")
    }

    static func moderation() async throws -> ModerationData {
        try await get("/api/admin/moderation")
    }

    static func verifiedCoverage(days: Int = 30) async throws -> VerifiedCoverage {
        try await get("/api/admin/verified?days=\(min(365, max(1, days)))")
    }

    static func decideSuggestion(id: String, decision: String, zomi: String?, english: String?, note: String?) async throws {
        var body: [String: Any] = ["id": id, "decision": decision]
        if let zomi, !zomi.isEmpty { body["zomi"] = zomi }
        if let english, !english.isEmpty { body["english"] = english }
        if let note, !note.isEmpty { body["note"] = note }
        try await post("/api/admin/suggestions/decide", body: body)
    }

    /// Staff reply: saved and shown to the sender under My messages, and emailed.
    static func replyFeedback(id: String, reply: String) async throws {
        try await post("/api/admin/feedback/reply", body: ["id": id, "reply": reply])
    }

    static func updateFeedback(id: String, status: String, note: String? = nil) async throws {
        var body: [String: Any] = ["id": id, "status": status]
        if let note, !note.isEmpty { body["note"] = note }
        try await post("/api/admin/feedback/update", body: body)
    }

    /// Fix (saves the corrected translation for everyone) or dismiss a report.
    static func resolveReport(id: String, status: String, sourceText: String, translation: String, sourceLang: String, targetLang: String) async throws {
        try await post("/api/admin/reports/resolve", body: [
            "id": id,
            "status": status,
            "sourceText": sourceText,
            "translation": translation,
            "sourceLang": sourceLang,
            "targetLang": targetLang,
        ])
    }

    static func announcements() async throws -> [Announcement] {
        struct Wrapper: Codable, Sendable { let announcements: [Announcement]? }
        let wrapper: Wrapper = try await get("/api/admin/announcements")
        return wrapper.announcements ?? []
    }

    static func saveAnnouncement(_ announcement: Announcement) async throws {
        try await post("/api/admin/announcements", body: [
            "id": announcement.id,
            "title": announcement.title,
            "body": announcement.body,
            "platform": announcement.platform,
        ])
    }

    static func deleteAnnouncement(id: String) async throws {
        try await request("DELETE", "/api/admin/announcements/\(id)", body: nil)
    }

    static func dismissMissingWord(_ row: MissingWordRow) async throws {
        try await post("/api/admin/missing-words/dismiss", body: ["word": row.word, "source": row.source])
    }

    // MARK: - Transport

    private static func makeRequest(_ method: String, _ path: String, body: [String: Any]?) throws -> URLRequest {
        guard let url = URL(string: baseURL + path) else { throw AdminError.failed(L("Could not reach the server.")) }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 25
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(TranslationService.shared.anonymousId, forHTTPHeaderField: "X-Anonymous-Id")
        if let token = TranslationService.currentAccessToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        return request
    }

    private static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        let decoder = JSONDecoder()
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw AdminError.failed(L("The server sent something this version cannot read. Update the app."))
        }
    }

    private static func get<T: Decodable>(_ path: String) async throws -> T {
        let (data, response) = try await URLSession.shared.data(for: makeRequest("GET", path, body: nil))
        try checkStatus(response, data: data)
        return try decode(T.self, from: data)
    }

    private static func post(_ path: String, body: [String: Any]) async throws {
        try await request("POST", path, body: body)
    }

    private static func request(_ method: String, _ path: String, body: [String: Any]?) async throws {
        let (data, response) = try await URLSession.shared.data(for: makeRequest(method, path, body: body))
        try checkStatus(response, data: data)
    }

    private static func checkStatus(_ response: URLResponse, data: Data) throws {
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard !(200..<300).contains(status) else { return }
        let code = ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any])?["error"] as? String
        throw AdminError.failed(message(for: code, status: status))
    }

    private static func message(for code: String?, status: Int) -> String {
        switch code {
        case "forbidden", "forbidden_role", "insufficient_role":
            return L("Your role cannot do this.")
        case "reauth_required":
            return L("For safety, sign out and sign in again before making this change.")
        case "unauthorized", "invalid_token", "missing_token":
            return L("Please sign in again.")
        case "rate_limited", "TOO_MANY_REQUESTS":
            return L("Too many at once. Please wait a moment.")
        case "blocked":
            return L("Sending isn't available on this device right now.")
        case "missing_value":
            return L("Fill in both fields first.")
        case "invalid_json":
            return L("Something was missing in the request. Please try again.")
        default:
            return status == 403 ? L("Your role cannot do this.") : L("Could not reach the server. Please try again.")
        }
    }
}
