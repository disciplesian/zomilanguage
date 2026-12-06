import Foundation
import SwiftUI

/// Local translation cache + history. Mirrors expo TranslationCacheContext,
/// and also powers the History tab (local-first).
@Observable
final class TranslationStore {
    private static let key = "zomi_translation_cache_v1"
    private static let maxEntries = 200

    private static let deletedKey = "zomi_translation_deleted_v1"
    private static let maxDeleted = 500

    private(set) var entries: [SavedTranslation] = []
    /// Sync key -> when the user removed it, so a removal reaches other devices.
    private(set) var deleted: [String: Date] = [:]
    /// Called after every change the user makes (history sync listens).
    @ObservationIgnored var onLocalChange: (() -> Void)?

    init() {
        if ScreenshotDemo.isActive {
            entries = ScreenshotDemo.entries
        } else {
            load()
        }
    }

    /// Replaces local history with the result of merging with the account.
    func applySynced(entries newEntries: [SavedTranslation], deleted newDeleted: [String: Date]) {
        entries = Array(newEntries.prefix(Self.maxEntries))
        deleted = newDeleted
        persist()
    }

    func lookup(text: String, target: String) -> SavedTranslation? {
        let k = SavedTranslation.makeCacheKey(text: text, target: target)
        return entries.first { $0.cacheKey == k }
    }

    func save(_ translation: SavedTranslation) {
        let k = translation.cacheKey
        entries.removeAll { $0.cacheKey == k }
        entries.insert(translation, at: 0)
        if entries.count > Self.maxEntries { entries = Array(entries.prefix(Self.maxEntries)) }
        persist()
        onLocalChange?()
    }

    func toggleFavorite(id: String) {
        guard let index = entries.firstIndex(where: { $0.id == id }) else { return }
        entries[index].isFavorite.toggle()
        entries[index].updatedAt = Date()
        persist()
        onLocalChange?()
    }

    func remove(id: String) {
        let now = Date()
        for item in entries where item.id == id {
            deleted[HistorySyncMerge.syncKey(for: item)] = now
        }
        entries.removeAll { $0.id == id }
        trimDeleted()
        persist()
        onLocalChange?()
    }

    func clear() {
        let now = Date()
        for item in entries {
            deleted[HistorySyncMerge.syncKey(for: item)] = now
        }
        entries = []
        trimDeleted()
        persist()
        onLocalChange?()
    }

    private func trimDeleted() {
        guard deleted.count > Self.maxDeleted else { return }
        let kept = deleted.sorted { $0.value > $1.value }.prefix(Self.maxDeleted)
        deleted = Dictionary(uniqueKeysWithValues: kept.map { ($0.key, $0.value) })
    }

    private func load() {
        guard let data = UserDefaults.standard.data(forKey: Self.key),
              let decoded = try? JSONDecoder().decode([SavedTranslation].self, from: data) else { return }
        entries = Array(decoded.prefix(Self.maxEntries))
        if let data = UserDefaults.standard.data(forKey: Self.deletedKey),
           let decodedDeleted = try? JSONDecoder().decode([String: Date].self, from: data) {
            deleted = decodedDeleted
        }
    }

    private func persist() {
        guard !ScreenshotDemo.isActive else { return }
        if let data = try? JSONEncoder().encode(entries) {
            UserDefaults.standard.set(data, forKey: Self.key)
        }
        if let data = try? JSONEncoder().encode(deleted) {
            UserDefaults.standard.set(data, forKey: Self.deletedKey)
        }
    }
}
