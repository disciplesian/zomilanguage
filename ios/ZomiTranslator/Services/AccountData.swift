import Foundation

/// GET/PUT of per-account JSON on the shared backend (Learn progress and
/// collections), plus a small file store on the phone.
nonisolated enum AccountData {
    static var baseURL: String {
        let url = Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL
        if !url.isEmpty { return url.hasSuffix("/") ? String(url.dropLast()) : url }
        return "https://zomilanguage-backend.rork.app"
    }

    /// Returns the value under `field` in the response, or nil on any failure.
    static func send(_ method: String, path: String, token: String, field: String, body: Any? = nil) async -> Any? {
        guard let url = URL(string: "\(baseURL)/api\(path)") else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            request.httpBody = try? JSONSerialization.data(withJSONObject: [field: body])
        }
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                #if DEBUG
                print("account_sync_failed path=\(path) method=\(method) status=\((response as? HTTPURLResponse)?.statusCode ?? 0)")
                #endif
                return nil
            }
            let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            return json?[field]
        } catch {
            #if DEBUG
            print("account_sync_error path=\(path) error=\(error.localizedDescription)")
            #endif
            return nil
        }
    }

    static func fileURL(_ name: String) -> URL {
        let dir = (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true))
            ?? FileManager.default.temporaryDirectory
        return dir.appendingPathComponent(name)
    }

    static func readJSON(_ name: String) -> Any? {
        guard let data = try? Data(contentsOf: fileURL(name)) else { return nil }
        return try? JSONSerialization.jsonObject(with: data)
    }

    static func write<T: Encodable>(_ value: T, to name: String) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        try? data.write(to: fileURL(name), options: .atomic)
    }
}
