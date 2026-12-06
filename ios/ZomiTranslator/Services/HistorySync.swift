import Foundation
import CryptoKit

/// Merge rules shared with the Android app and the website, so every device
/// ends up with the same history.
nonisolated enum HistorySyncMerge {
    static let maxItems = 200
    static let maxDeleted = 500

    /// SHA-256 of "target::trimmed lowercased source". The same text and
    /// direction is the same item on every device.
    static func syncKey(source: String, target: String) -> String {
        let normalized = "\(target)::\(source.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())"
        let digest = SHA256.hash(data: Data(normalized.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    static func syncKey(for item: SavedTranslation) -> String {
        syncKey(source: item.sourceText, target: item.targetLanguage)
    }

    static func merge(
        local: [SavedTranslation], localDeleted: [String: Date],
        remote: [SavedTranslation], remoteDeleted: [String: Date]
    ) -> (items: [SavedTranslation], deleted: [String: Date]) {
        var deleted = localDeleted
        for (key, date) in remoteDeleted where (deleted[key] ?? .distantPast) < date {
            deleted[key] = date
        }
        var byKey: [String: SavedTranslation] = [:]
        for item in local + remote {
            let key = syncKey(for: item)
            if let existing = byKey[key], existing.lastChanged >= item.lastChanged { continue }
            byKey[key] = item
        }
        let items = byKey
            .filter { key, item in
                guard let removedAt = deleted[key] else { return true }
                return removedAt < item.lastChanged
            }
            .values
            .sorted { $0.createdAt > $1.createdAt }
        let keptDeleted = deleted.sorted { $0.value > $1.value }.prefix(maxDeleted)
        return (
            Array(items.prefix(maxItems)),
            Dictionary(uniqueKeysWithValues: keptDeleted.map { ($0.key, $0.value) })
        )
    }
}

/// Keeps a signed-in user's history the same on iPhone, Android and the
/// website: pulls the account's history, merges, saves, then pushes back.
@Observable
final class HistorySync {
    private(set) var isSyncing = false
    private(set) var lastSyncedAt: Date?

    @ObservationIgnored private weak var store: TranslationStore?
    @ObservationIgnored private weak var auth: AuthManager?
    @ObservationIgnored private var debounceTask: Task<Void, Never>?
    @ObservationIgnored private var pendingAgain = false

    func attach(store: TranslationStore, auth: AuthManager) {
        self.store = store
        self.auth = auth
        store.onLocalChange = { [weak self] in self?.scheduleSync() }
    }

    /// Sync shortly after a change, so quick edits go up together.
    func scheduleSync() {
        guard auth?.isSignedIn == true else { return }
        debounceTask?.cancel()
        debounceTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(1500))
            guard !Task.isCancelled else { return }
            await self?.syncNow()
        }
    }

    func syncNow() async {
        guard !ScreenshotDemo.isActive, let store, let auth, auth.isSignedIn else { return }
        if isSyncing { pendingAgain = true; return }
        isSyncing = true
        defer {
            isSyncing = false
            if pendingAgain { pendingAgain = false; scheduleSync() }
        }
        guard let token = await auth.getAccessToken() else { return }

        do {
            let remote = try await pull(token: token)
            let merged = HistorySyncMerge.merge(
                local: store.entries, localDeleted: store.deleted,
                remote: remote.items, remoteDeleted: remote.deleted
            )
            store.applySynced(entries: merged.items, deleted: merged.deleted)
            try await push(token: token, items: merged.items, deleted: merged.deleted)
            lastSyncedAt = Date()
            #if DEBUG
            print("history_sync ok items=\(merged.items.count) deleted=\(merged.deleted.count)")
            #endif
        } catch {
            // Offline or server busy: the next change, sign-in or app open retries.
            #if DEBUG
            print("history_sync failed error=\(error.localizedDescription)")
            #endif
        }
    }

    // MARK: - Network

    private var baseURL: String {
        let url = Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL
        if !url.isEmpty { return url.hasSuffix("/") ? String(url.dropLast()) : url }
        return "https://zomilanguage-backend.rork.app"
    }

    private func request(_ path: String, token: String, body: Data) throws -> URLRequest {
        guard let url = URL(string: "\(baseURL)/api\(path)") else { throw URLError(.badURL) }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.httpBody = body
        return request
    }

    private func pull(token: String) async throws -> (items: [SavedTranslation], deleted: [String: Date]) {
        let (data, response) = try await URLSession.shared.data(for: request("/sync/pull", token: token, body: Data("{}".utf8)))
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        let decoded = try JSONDecoder().decode(SyncPullResponse.self, from: data)
        let items = (decoded.translations ?? []).compactMap { $0.value?.toSaved() }
        var deleted: [String: Date] = [:]
        for mark in (decoded.deleted ?? []).compactMap(\.value) where mark.deletedAt > 0 {
            let date = Date(timeIntervalSince1970: mark.deletedAt / 1000)
            if (deleted[mark.key] ?? .distantPast) < date { deleted[mark.key] = date }
        }
        return (items, deleted)
    }

    private func push(token: String, items: [SavedTranslation], deleted: [String: Date]) async throws {
        let body = SyncPushBody(
            translations: items.map(WireTranslation.init),
            deleted: deleted.map { WireDeletion(key: $0.key, deletedAt: ($0.value.timeIntervalSince1970 * 1000).rounded()) }
        )
        let data = try JSONEncoder().encode(body)
        let (_, response) = try await URLSession.shared.data(for: request("/sync/push", token: token, body: data))
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
    }
}

// MARK: - Wire format (times in milliseconds)

nonisolated private struct WireTranslation: Codable, Sendable {
    let key: String
    let sourceText: String
    let translatedText: String
    let sourceLanguage: String
    let targetLanguage: String
    let confidence: Double?
    let model: String?
    let createdAt: Double
    let updatedAt: Double?
    let isFavorite: Bool?

    init(_ item: SavedTranslation) {
        key = HistorySyncMerge.syncKey(for: item)
        sourceText = item.sourceText
        translatedText = item.translatedText
        sourceLanguage = item.sourceLanguage
        targetLanguage = item.targetLanguage
        confidence = Double(item.confidence)
        model = item.model
        createdAt = (item.createdAt.timeIntervalSince1970 * 1000).rounded()
        updatedAt = (item.lastChanged.timeIntervalSince1970 * 1000).rounded()
        isFavorite = item.isFavorite
    }

    func toSaved() -> SavedTranslation? {
        guard !sourceText.isEmpty, !translatedText.isEmpty else { return nil }
        let created = Date(timeIntervalSince1970: createdAt / 1000)
        return SavedTranslation(
            id: key,
            sourceText: sourceText,
            translatedText: translatedText,
            sourceLanguage: sourceLanguage,
            targetLanguage: targetLanguage,
            confidence: Int(confidence ?? 0),
            model: model,
            createdAt: created,
            updatedAt: updatedAt.map { Date(timeIntervalSince1970: $0 / 1000) } ?? created,
            isFavorite: isFavorite ?? false
        )
    }
}

nonisolated private struct WireDeletion: Codable, Sendable {
    let key: String
    let deletedAt: Double
}

/// One array element that may not decode; a bad one is skipped, not fatal.
nonisolated private struct Lossy<T: Decodable & Sendable>: Decodable, Sendable {
    let value: T?
    init(from decoder: Decoder) throws {
        value = try? T(from: decoder)
    }
}

nonisolated private struct SyncPullResponse: Decodable, Sendable {
    let translations: [Lossy<WireTranslation>]?
    let deleted: [Lossy<WireDeletion>]?
}

nonisolated private struct SyncPushBody: Encodable, Sendable {
    let translations: [WireTranslation]
    let deleted: [WireDeletion]
}
