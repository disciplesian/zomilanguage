import Foundation

/// Text read from a photo: the whole text and the lines the camera screen
/// translates one by one.
nonisolated struct PhotoReadResult: Sendable {
    let text: String
    let lines: [String]
}

/// Voice and camera uploads. Mirrors the backend's /media endpoints: audio
/// becomes text, and a photo of a sign or page is read into lines. Guests can
/// use both (rate limited); the translation itself then goes through the
/// normal translation engine with its word allowance.
nonisolated final class MediaService: Sendable {
    static let shared = MediaService()

    nonisolated struct MediaError: Error, Sendable {
        let code: String
        /// A friendly message the backend attached, when it sent one.
        let message: String?

        init(_ code: String, message: String? = nil) {
            self.code = code
            self.message = message
        }
    }

    private let baseURL: String
    private let anonymousIdProvider: @Sendable () -> String

    init(
        baseURL: String = {
            let url = (Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL)
            if !url.isEmpty {
                return url.hasSuffix("/") ? String(url.dropLast()) : url
            }
            return "https://zomilanguage-backend.rork.app"
        }(),
        anonymousIdProvider: @escaping @Sendable () -> String = { TranslationService.shared.anonymousId }
    ) {
        self.baseURL = baseURL
        self.anonymousIdProvider = anonymousIdProvider
    }

    /// POST /media/transcribe: { mimeType, data, language } → { text }.
    /// Throws MediaError with the server's code (for example "no_speech").
    func transcribe(mimeType: String, base64: String, language: String) async throws -> String {
        let json = try await Self.post(
            baseURL: baseURL,
            path: "/media/transcribe",
            body: ["mimeType": mimeType, "data": base64, "language": language, "anonymousId": anonymousIdProvider()],
            anonymousId: anonymousIdProvider()
        )
        guard let text = json["text"] as? String, !text.isEmpty else {
            throw MediaError((json["error"] as? String) ?? "no_speech", message: json["message"] as? String)
        }
        return text
    }

    /// POST /media/read-photo: { mimeType, data } → { text, lines }.
    func readPhoto(mimeType: String, base64: String) async throws -> PhotoReadResult {
        let json = try await Self.post(
            baseURL: baseURL,
            path: "/media/read-photo",
            body: ["mimeType": mimeType, "data": base64, "anonymousId": anonymousIdProvider()],
            anonymousId: anonymousIdProvider()
        )
        guard let text = json["text"] as? String else {
            throw MediaError((json["error"] as? String) ?? "no_text", message: json["message"] as? String)
        }
        let lines = ((json["lines"] as? [Any]) ?? []).compactMap { $0 as? String }
        return PhotoReadResult(text: text, lines: lines)
    }

    // MARK: - Shared request helper

    private static func post(baseURL: String, path: String, body: [String: Any], anonymousId: String) async throws -> [String: Any] {
        guard let url = URL(string: "\(baseURL)\(path)") else {
            throw MediaError("invalid_url")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(anonymousId, forHTTPHeaderField: "X-Anonymous-Id")
        if let accessToken = TranslationService.currentAccessToken() {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }
        request.timeoutInterval = 90
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw MediaError("network") }
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard http.statusCode == 200 else {
            throw MediaError((json["error"] as? String) ?? "HTTP \(http.statusCode)", message: json["message"] as? String)
        }
        return json
    }
}
