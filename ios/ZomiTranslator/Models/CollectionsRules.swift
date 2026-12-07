import Foundation

/// Collections: a person's own named word lists, synced to every device.
/// Ported line for line from expo/backend/collectionsRules.ts so the iPhone,
/// the other apps and the server merge the same way. Times are milliseconds.
nonisolated struct CollectionItem: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var front: String
    var back: String
    var from: String
    var to: String
    var source: String
    var addedAt: Int64
    var updatedAt: Int64
    var deleted: Bool?

    var isDeleted: Bool { deleted == true }
    var resultSource: ResultSource {
        switch source {
        case "verified": .verified
        case "offline": .offline
        default: .ai
        }
    }
}

nonisolated struct WordCollection: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var name: String
    var color: String
    var createdAt: Int64
    var updatedAt: Int64
    var deleted: Bool?
    var items: [String: CollectionItem]

    var isDeleted: Bool { deleted == true }

    /// Live words, newest first.
    var list: [CollectionItem] {
        items.values.filter { !$0.isDeleted }.sorted { $0.addedAt > $1.addedAt }
    }
}

nonisolated struct CollectionsData: Codable, Equatable, Sendable {
    var collections: [String: WordCollection] = [:]
    static let empty = CollectionsData()
}

nonisolated enum CollectionsRules {
    static let maxLists = 30
    static let maxItemsPerList = 300
    static let maxItemsTotal = 1500
    static let tombstoneDays: Int64 = 60
    static let colors = ["#00F0FF", "#4DE8C2", "#FFB547", "#FF8FB1", "#B9A6FF", "#FFF200"]
    static let defaultName = "My words"

    private static let maxText = 400
    private static let maxName = 40
    private static let day: Int64 = 86_400_000

    static func nowMs() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }

    private static func int(_ v: Any?) -> Int64 {
        guard let n = v as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return 0 }
        let d = n.doubleValue
        guard d.isFinite, d >= 0 else { return 0 }
        return Int64(min(9_007_199_254_740_991, d.rounded()))
    }

    private static func text(_ v: Any?, _ max: Int) -> String {
        guard let s = v as? String else { return "" }
        let collapsed = s.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
        return String(collapsed.prefix(max))
    }

    private static func lang(_ v: Any?, _ fallback: String) -> String {
        if let s = v as? String, s == "english" || s == "zomi" { return s }
        return fallback
    }

    /// `=== true` in JavaScript: a JSON boolean true, not the number 1.
    private static func isTrue(_ v: Any?) -> Bool {
        guard let n = v as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() else { return false }
        return n.boolValue
    }

    private static func validId(_ s: String) -> Bool {
        s.range(of: #"^[A-Za-z0-9_-]{1,40}$"#, options: .regularExpression) != nil
    }

    private static func validColor(_ s: String) -> Bool {
        s.range(of: #"^#[0-9A-Fa-f]{6}$"#, options: .regularExpression) != nil
    }

    private static func idMatches(_ raw: [String: Any], _ key: String) -> Bool {
        guard let v = raw["id"] else { return true }
        return (v as? String) == key
    }

    private static func cleanItem(_ key: String, _ value: Any?, now: Int64) -> CollectionItem? {
        guard let raw = value as? [String: Any], validId(key), idMatches(raw, key) else { return nil }
        let updatedAt = int(raw["updatedAt"])
        if isTrue(raw["deleted"]) {
            if now - updatedAt > tombstoneDays * day { return nil }
            return CollectionItem(id: key, front: "", back: "", from: "english", to: "zomi", source: "ai",
                                  addedAt: int(raw["addedAt"]), updatedAt: updatedAt, deleted: true)
        }
        let front = text(raw["front"], maxText)
        let back = text(raw["back"], maxText)
        guard !front.isEmpty, !back.isEmpty else { return nil }
        let from = lang(raw["from"], "english")
        let to = lang(raw["to"], from == "english" ? "zomi" : "english")
        let src = raw["source"] as? String
        let source = (src == "verified" || src == "offline") ? src! : "ai"
        let added = int(raw["addedAt"])
        return CollectionItem(id: key, front: front, back: back, from: from, to: to, source: source,
                              addedAt: added != 0 ? added : updatedAt, updatedAt: updatedAt, deleted: nil)
    }

    private static func cleanCollection(_ key: String, _ value: Any?, now: Int64) -> WordCollection? {
        guard let raw = value as? [String: Any], validId(key), idMatches(raw, key) else { return nil }
        let updatedAt = int(raw["updatedAt"])
        let n = text(raw["name"], maxName)
        let name = n.isEmpty ? defaultName : n
        let c = raw["color"] as? String ?? ""
        let color = validColor(c) ? c.uppercased() : colors[0]
        let created = int(raw["createdAt"])
        let createdAt = created != 0 ? created : updatedAt
        if isTrue(raw["deleted"]) {
            if now - updatedAt > tombstoneDays * day { return nil }
            return WordCollection(id: key, name: name, color: color, createdAt: createdAt, updatedAt: updatedAt, deleted: true, items: [:])
        }
        var list: [CollectionItem] = []
        if let rawItems = raw["items"] as? [String: Any] {
            for (k, v) in rawItems {
                if let it = cleanItem(k, v, now: now) { list.append(it) }
            }
        }
        list.sort { $0.updatedAt != $1.updatedAt ? $0.updatedAt > $1.updatedAt : $0.id < $1.id }
        var items: [String: CollectionItem] = [:]
        for it in list.prefix(maxItemsPerList) { items[it.id] = it }
        return WordCollection(id: key, name: name, color: color, createdAt: createdAt, updatedAt: updatedAt, deleted: nil, items: items)
    }

    static func sanitize(_ input: Any?, now: Int64 = nowMs()) -> CollectionsData {
        guard let raw = input as? [String: Any], let rawCollections = raw["collections"] as? [String: Any] else { return .empty }
        var list: [WordCollection] = []
        for (k, v) in rawCollections {
            if let c = cleanCollection(k, v, now: now) { list.append(c) }
        }
        list.sort { $0.updatedAt != $1.updatedAt ? $0.updatedAt > $1.updatedAt : $0.id < $1.id }
        var kept = Array(list.prefix(maxLists))

        // Overall word limit: keep the newest words across every list.
        var all: [(c: String, it: CollectionItem)] = []
        for c in kept { for it in c.items.values { all.append((c.id, it)) } }
        if all.count > maxItemsTotal {
            all.sort { $0.it.updatedAt != $1.it.updatedAt ? $0.it.updatedAt > $1.it.updatedAt : $0.it.id < $1.it.id }
            let keep = Set(all.prefix(maxItemsTotal).map { "\($0.c)/\($0.it.id)" })
            for i in kept.indices {
                for iid in Array(kept[i].items.keys) where !keep.contains("\(kept[i].id)/\(iid)") {
                    kept[i].items.removeValue(forKey: iid)
                }
            }
        }
        var out: [String: WordCollection] = [:]
        for c in kept { out[c.id] = c }
        return CollectionsData(collections: out)
    }

    static func sanitize(_ data: CollectionsData, now: Int64 = nowMs()) -> CollectionsData {
        sanitize(jsonObject(data), now: now)
    }

    static func jsonObject(_ data: CollectionsData) -> Any? {
        guard let encoded = try? JSONEncoder().encode(data) else { return nil }
        return try? JSONSerialization.jsonObject(with: encoded)
    }

    private static func newer<T>(_ a: T, _ b: T, updated: (T) -> Int64, deleted: (T) -> Bool, tie: (T, T) -> Bool) -> T {
        if updated(a) != updated(b) { return updated(a) > updated(b) ? a : b }
        // Same time: a deletion wins, then a fixed order so both sides agree.
        if deleted(a) != deleted(b) { return deleted(a) ? a : b }
        return tie(a, b) ? a : b
    }

    private static func itemKey(_ i: CollectionItem) -> String {
        "\(i.front)\u{0}\(i.back)\u{0}\(i.from)\u{0}\(i.source)"
    }

    /// Joins two copies (phone and server). Same result either way round.
    static func merge(_ a: CollectionsData, _ b: CollectionsData, now: Int64 = nowMs()) -> CollectionsData {
        var out: [String: WordCollection] = [:]
        let ids = Set(a.collections.keys).union(b.collections.keys)
        for id in ids {
            let x = a.collections[id]
            let y = b.collections[id]
            guard let x, let y else {
                if let one = x ?? y { out[id] = one }
                continue
            }
            var meta = newer(x, y, updated: \.updatedAt, deleted: \.isDeleted) { p, q in
                "\(p.name)\(p.color)" >= "\(q.name)\(q.color)"
            }
            if meta.isDeleted {
                meta.items = [:]
                out[id] = meta
                continue
            }
            var items: [String: CollectionItem] = [:]
            for iid in Set(x.items.keys).union(y.items.keys) {
                let p = x.items[iid]
                let q = y.items[iid]
                if let p, let q {
                    items[iid] = newer(p, q, updated: \.updatedAt, deleted: \.isDeleted) { m, n in itemKey(m) >= itemKey(n) }
                } else if let one = p ?? q {
                    items[iid] = one
                }
            }
            meta.items = items
            let xc = x.createdAt != 0 ? x.createdAt : meta.createdAt
            let yc = y.createdAt != 0 ? y.createdAt : meta.createdAt
            meta.createdAt = min(xc, yc)
            out[id] = meta
        }
        return sanitize(CollectionsData(collections: out), now: now)
    }

    /// Live (not deleted) lists, newest first.
    static func live(_ data: CollectionsData) -> [WordCollection] {
        data.collections.values.filter { !$0.isDeleted }.sorted { $0.updatedAt > $1.updatedAt }
    }

    static func newId() -> String {
        let alphabet = Array("0123456789abcdefghijklmnopqrstuvwxyz")
        let time = String(nowMs(), radix: 36)
        let random = String((0..<6).map { _ in alphabet[Int.random(in: 0..<36)] })
        return time + random
    }
}
