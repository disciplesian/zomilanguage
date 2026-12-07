import Foundation

/// The week's document allowance, as the backend reports it.
nonisolated struct DocumentAllowance: Sendable, Equatable {
    var limit: Int = 3
    var used: Int = 0
    var remaining: Int = 3
    var maxWords: Int = 7000
    /// When the weekly count resets.
    var resetAt: Date?

    static func == (lhs: DocumentAllowance, rhs: DocumentAllowance) -> Bool {
        lhs.limit == rhs.limit && lhs.used == rhs.used && lhs.remaining == rhs.remaining
            && lhs.maxWords == rhs.maxWords && lhs.resetAt == rhs.resetAt
    }
}

/// One section of a document: a piece of the original and its translation.
nonisolated struct DocumentSection: Sendable, Identifiable, Equatable {
    var id: Int { index }
    let index: Int
    let text: String
    var translation: String?
    var source: ResultSource?
    var wordsVerified: Int?
    var wordsTotal: Int?
}

/// A row in the documents library.
nonisolated struct DocumentSummary: Sendable, Identifiable, Equatable {
    let id: String
    var title: String
    let sourceLang: String
    let targetLang: String
    var status: String
    let sectionCount: Int
    var sectionsDone: Int
    let wordCount: Int
    var wordsTotal: Int
    var wordsVerified: Int
    let createdAt: Date?
    var updatedAt: Date?
}

/// The offer the server makes for a document longer than the word limit:
/// parts that each fit, cut at paragraph breaks.
nonisolated struct DocumentPartOffer: Sendable, Identifiable, Equatable {
    var id: Int { index }
    let index: Int
    /// Offsets into the normalized text.
    let start: Int
    let end: Int
    let words: Int
    let preview: String
}

/// A document with its sections, as the detail endpoint returns it.
nonisolated struct DocumentRecord: Sendable, Identifiable, Equatable {
    var summary: DocumentSummary
    var sections: [DocumentSection]

    var id: String { summary.id }
}

/// A finished section translation, as /documents/:id/translate answers.
nonisolated struct SectionTranslation: Sendable, Equatable {
    let index: Int
    let translation: String
    let source: ResultSource?
    let wordsTotal: Int?
    let wordsVerified: Int?
    let status: String?
    let sectionsDone: Int?
    let sectionCount: Int?
}

/// Client for the shared backend's document endpoints. Signed-in only.
nonisolated final class DocumentsService: Sendable {
    static let shared = DocumentsService()

    nonisolated struct DocumentsError: Error, Sendable {
        var code: String
        var message: String?
        /// "too_long": the word counts and the parts the server offered.
        var words: Int?
        var maxWords: Int?
        var parts: [DocumentPartOffer]?
        var allowance: DocumentAllowance?
    }

    private let baseURL: String

    init(baseURL: String = {
        let url = (Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL)
        if !url.isEmpty {
            return url.hasSuffix("/") ? String(url.dropLast()) : url
        }
        return "https://zomilanguage-backend.rork.app"
    }()) {
        self.baseURL = baseURL
    }

    // MARK: - Parsing

    private static let isoDate: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoDatePlain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static func date(_ raw: Any?) -> Date? {
        guard let s = raw as? String else { return nil }
        return isoDate.date(from: s) ?? isoDatePlain.date(from: s)
    }

    private static func allowance(_ raw: Any?) -> DocumentAllowance? {
        guard let json = raw as? [String: Any] else { return nil }
        var a = DocumentAllowance()
        if let v = json["limit"] as? Int { a.limit = v }
        if let v = json["used"] as? Int { a.used = v }
        if let v = json["remaining"] as? Int { a.remaining = v }
        if let v = json["maxWords"] as? Int, v > 0 { a.maxWords = v }
        a.resetAt = date(json["resetAt"])
        return a
    }

    private static func summary(_ json: [String: Any]) -> DocumentSummary? {
        guard let id = (json["id"] as? String) else { return nil }
        return DocumentSummary(
            id: id,
            title: (json["title"] as? String) ?? "",
            sourceLang: (json["source_lang"] as? String) ?? "zomi",
            targetLang: (json["target_lang"] as? String) ?? "english",
            status: (json["status"] as? String) ?? "created",
            sectionCount: (json["section_count"] as? Int) ?? 0,
            sectionsDone: (json["sections_done"] as? Int) ?? 0,
            wordCount: (json["word_count"] as? Int) ?? 0,
            wordsTotal: (json["words_total"] as? Int) ?? 0,
            wordsVerified: (json["words_verified"] as? Int) ?? 0,
            createdAt: date(json["created_at"]),
            updatedAt: date(json["updated_at"])
        )
    }

    private static func sections(_ raw: Any?) -> [DocumentSection] {
        guard let list = raw as? [[String: Any]] else { return [] }
        return list.enumerated().map { index, item in
            DocumentSection(
                index: index,
                text: (item["text"] as? String) ?? "",
                translation: item["translation"] as? String,
                source: ResultSource.from(source: item["kind"] as? String, model: ""),
                wordsVerified: item["words_verified"] as? Int ?? item["wordsVerified"] as? Int,
                wordsTotal: item["words_total"] as? Int ?? item["wordsTotal"] as? Int
            )
        }
    }

    private static func parts(_ raw: Any?) -> [DocumentPartOffer] {
        guard let list = raw as? [[String: Any]] else { return [] }
        return list.compactMap { item in
            guard let index = item["index"] as? Int,
                  let start = item["start"] as? Int,
                  let end = item["end"] as? Int else { return nil }
            return DocumentPartOffer(
                index: index,
                start: start,
                end: end,
                words: (item["words"] as? Int) ?? 0,
                preview: (item["preview"] as? String) ?? ""
            )
        }
    }

    // MARK: - Requests

    private func request(path: String, method: String, body: [String: Any]? = nil) async throws -> [String: Any] {
        guard let accessToken = TranslationService.currentAccessToken() else {
            throw DocumentsError(code: "unauthorized")
        }
        guard let url = URL(string: "\(baseURL)\(path)") else {
            throw DocumentsError(code: "invalid_url")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 120
        if let body {
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw DocumentsError(code: "network") }
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard http.statusCode == 200 else {
            throw DocumentsError(
                code: (json["error"] as? String) ?? "HTTP \(http.statusCode)",
                message: json["message"] as? String,
                words: json["words"] as? Int,
                maxWords: json["maxWords"] as? Int,
                parts: Self.parts(json["parts"]),
                allowance: Self.allowance(json["allowance"])
            )
        }
        return json
    }

    /// The library plus this week's allowance.
    func list() async throws -> (documents: [DocumentSummary], allowance: DocumentAllowance?) {
        let json = try await request(path: "/documents", method: "GET")
        let documents = ((json["documents"] as? [Any]) ?? []).compactMap { $0 as? [String: Any] }
            .compactMap(Self.summary)
        return (documents, Self.allowance(json["allowance"]))
    }

    /// One document with its sections.
    func get(id: String) async throws -> DocumentRecord {
        let json = try await request(path: "/documents/\(id)", method: "GET")
        guard let raw = json["document"] as? [String: Any],
              let summary = Self.summary(raw) else {
            throw DocumentsError(code: "not_found")
        }
        return DocumentRecord(summary: summary, sections: Self.sections(raw["sections"]))
    }

    /// This week's allowance alone.
    func allowance() async throws -> DocumentAllowance {
        let json = try await request(path: "/documents/allowance", method: "GET")
        guard let a = Self.allowance(json["allowance"]) else {
            throw DocumentsError(code: "documents_failed")
        }
        return a
    }

    /// Reads a PDF or a photo into text for the preview. Uses none of the
    /// week's documents.
    func extract(mimeType: String, base64: String) async throws -> String {
        let json = try await request(path: "/documents/extract", method: "POST", body: ["mimeType": mimeType, "data": base64])
        guard let text = json["text"] as? String, !text.isEmpty else {
            throw DocumentsError(code: (json["error"] as? String) ?? "no_text", message: json["message"] as? String)
        }
        return text
    }

    /// Creates a document. Throws with `parts` filled when the text is longer
    /// than the limit — each part can then be created as its own document.
    func create(title: String, text: String, source: String, target: String) async throws -> (id: String, allowance: DocumentAllowance?) {
        let json = try await request(
            path: "/documents",
            method: "POST",
            body: ["title": title, "text": text, "sourceLanguage": source, "targetLanguage": target]
        )
        guard let id = json["id"] as? String else {
            throw DocumentsError(code: "documents_failed", allowance: Self.allowance(json["allowance"]))
        }
        return (id, Self.allowance(json["allowance"]))
    }

    /// Translates one section (default: the next one not yet done).
    func translateSection(id: String, index: Int? = nil) async throws -> SectionTranslation {
        let json = try await request(
            path: "/documents/\(id)/translate",
            method: "POST",
            body: index.map { ["index": $0] } ?? [:]
        )
        guard let idx = json["index"] as? Int, let translation = json["translation"] as? String else {
            // Nothing left to do; the document is finished.
            throw DocumentsError(code: "already_done")
        }
        return SectionTranslation(
            index: idx,
            translation: translation,
            source: ResultSource.from(source: json["kind"] as? String, model: ""),
            wordsTotal: json["wordsTotal"] as? Int,
            wordsVerified: json["wordsVerified"] as? Int,
            status: json["status"] as? String,
            sectionsDone: json["sectionsDone"] as? Int,
            sectionCount: json["sectionCount"] as? Int
        )
    }

    func rename(id: String, title: String) async throws {
        _ = try await request(path: "/documents/\(id)", method: "PATCH", body: ["title": title])
    }

    func delete(id: String) async throws {
        _ = try await request(path: "/documents/\(id)", method: "DELETE")
    }
}
