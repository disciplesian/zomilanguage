import Foundation

/// One row of the bundled verified dictionary (same data as the iPhone app).
nonisolated struct DictionaryEntry: Identifiable, Hashable, Sendable {
    let english: String
    let pos: String
    let zomi: String
    let category: String

    var id: String { "\(english)|\(pos)|\(zomi)" }
}

/// The iPhone app's dictionary lookup, trimmed for the watch: exact verified
/// answers first, then ranked matches, tone marks and case ignored. Works
/// fully offline. Keep in step with ZomiTranslator/Models/DictionaryData.swift.
nonisolated enum DictionaryData {
    private struct Payload: Decodable {
        let entries: [[String]]
    }

    struct SearchIndex: Sendable {
        let entries: [DictionaryEntry]
        let english: [String]
        let zomi: [String]
        let exactEnglish: [String: [Int]]
        let exactZomi: [String: [Int]]
    }

    nonisolated(unsafe) private static var indexCache: SearchIndex?
    private static let lock = NSLock()

    static func fold(_ s: String) -> String {
        s.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil)
            .replacingOccurrences(of: "\u{2019}", with: "'")
            .replacingOccurrences(of: "\u{2018}", with: "'")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func zomiParts(_ zomi: String) -> [String] {
        zomi.replacingOccurrences(of: #"\([^)]*\)"#, with: " ", options: .regularExpression)
            .split(whereSeparator: { $0 == "," || $0 == ";" || $0 == "/" })
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: ".!?")) }
            .filter { !$0.isEmpty && $0.count <= 40 && $0.split(separator: " ").count <= 5 }
    }

    private static func load() -> [DictionaryEntry] {
        guard let url = Bundle.main.url(forResource: "dictionary", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let payload = try? JSONDecoder().decode(Payload.self, from: data) else { return [] }
        return payload.entries.compactMap { row in
            guard row.count >= 4 else { return nil }
            return DictionaryEntry(english: row[0], pos: row[1], zomi: row[2], category: row[3])
        }
    }

    static var isReady: Bool {
        lock.lock()
        defer { lock.unlock() }
        return indexCache != nil
    }

    /// Builds the index once. Call off the main thread (see `prepare()`).
    static func index() -> SearchIndex {
        lock.lock()
        defer { lock.unlock() }
        if let indexCache { return indexCache }
        let all = load()
        var english: [String] = []
        var zomi: [String] = []
        english.reserveCapacity(all.count)
        zomi.reserveCapacity(all.count)
        var exactEnglish: [String: [Int]] = [:]
        var zomiRanked: [String: [(position: Int, index: Int)]] = [:]
        for (i, e) in all.enumerated() {
            let en = fold(e.english)
            english.append(en)
            zomi.append(fold(e.zomi))
            exactEnglish[en, default: []].append(i)
            guard e.english.range(of: #"^[A-Za-z][A-Za-z' -]*$"#, options: .regularExpression) != nil else { continue }
            for (position, part) in zomiParts(e.zomi).enumerated() {
                zomiRanked[fold(part), default: []].append((position, i))
            }
        }
        let sortedEnglish = english.sorted()
        func lowerBound(_ key: String) -> Int {
            var lo = 0, hi = sortedEnglish.count
            while lo < hi {
                let mid = (lo + hi) / 2
                if sortedEnglish[mid] < key { lo = mid + 1 } else { hi = mid }
            }
            return lo
        }
        var popularityCache: [Int: Int] = [:]
        func popularity(_ i: Int) -> Int {
            if let cached = popularityCache[i] { return cached }
            let w = english[i]
            let value = w.count < 3
                ? lowerBound(w + "\u{1}") - lowerBound(w)
                : lowerBound(w + "\u{10FFFF}") - lowerBound(w)
            popularityCache[i] = value
            return value
        }
        var exactZomi: [String: [Int]] = [:]
        exactZomi.reserveCapacity(zomiRanked.count)
        for (key, list) in zomiRanked {
            exactZomi[key] = list
                .sorted {
                    if $0.position != $1.position { return $0.position < $1.position }
                    let pa = popularity($0.index), pb = popularity($1.index)
                    if pa != pb { return pa > pb }
                    return $0.index < $1.index
                }
                .map(\.index)
        }
        let built = SearchIndex(entries: all, english: english, zomi: zomi, exactEnglish: exactEnglish, exactZomi: exactZomi)
        indexCache = built
        return built
    }

    /// Loads the dictionary in the background so lookups never wait on it.
    static func prepare() async {
        await Task.detached(priority: .userInitiated) {
            _ = DictionaryData.index()
        }.value
    }

    /// Verified answer for a dictionary word or short phrase, or nil.
    static func instantTranslation(_ text: String, zomiToEnglish: Bool) -> (text: String, alternatives: [String])? {
        var q = fold(text)
        q = q.trimmingCharacters(in: CharacterSet(charactersIn: "\"'“”‘’.!?… "))
        q = q.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
        guard !q.isEmpty, q.count <= 80, q.split(separator: " ").count <= 5,
              q.rangeOfCharacter(from: CharacterSet(charactersIn: ".;:!?")) == nil else { return nil }
        let idx = index()
        var candidates: [String] = []
        if zomiToEnglish {
            guard let hits = idx.exactZomi[q], !hits.isEmpty else { return nil }
            candidates = hits.map { idx.entries[$0].english }
        } else {
            guard let hits = idx.exactEnglish[q], !hits.isEmpty else { return nil }
            for i in hits {
                let parts = idx.entries[i].zomi
                    .replacingOccurrences(of: #"\([^)]*\)"#, with: " ", options: .regularExpression)
                    .split(whereSeparator: { $0 == "," || $0 == ";" })
                    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression) }
                    .filter { !$0.isEmpty && $0.count <= 40 }
                candidates.append(contentsOf: parts.isEmpty ? [idx.entries[i].zomi] : parts)
            }
        }
        var seen = Set<String>()
        let unique = candidates.filter { seen.insert($0.lowercased()).inserted }
        guard let first = unique.first else { return nil }
        return (first, Array(unique.dropFirst().prefix(2)))
    }

    private static func withinOneEdit(_ a: [Character], _ b: [Character]) -> Bool {
        if abs(a.count - b.count) > 1 { return false }
        var i = 0, j = 0, edits = 0
        while i < a.count && j < b.count {
            if a[i] == b[j] { i += 1; j += 1; continue }
            edits += 1
            if edits > 1 { return false }
            if a.count > b.count { i += 1 } else if a.count < b.count { j += 1 } else { i += 1; j += 1 }
        }
        return edits + (a.count - i) + (b.count - j) <= 1
    }

    /// Ranked dictionary matches: exact → prefix → contains, then one-typo
    /// matches when nothing else is found.
    static func search(_ query: String, limit: Int = 6) -> [DictionaryEntry] {
        let q = fold(query)
        guard !q.isEmpty else { return [] }
        let idx = index()
        var scored: [(score: Int, index: Int)] = []
        var used = Set<Int>()
        for i in idx.exactEnglish[q] ?? [] where used.insert(i).inserted { scored.append((0, i)) }
        for i in idx.exactZomi[q] ?? [] where used.insert(i).inserted { scored.append((1, i)) }
        let short = q.count < 2
        for i in 0..<idx.english.count where !used.contains(i) {
            let en = idx.english[i]
            let zo = idx.zomi[i]
            let score: Int
            if en.hasPrefix(q) { score = 2 }
            else if zo.hasPrefix(q) { score = 3 }
            else if short { continue }
            else if en.contains(q) { score = 4 }
            else if zo.contains(q) { score = 5 }
            else { continue }
            scored.append((score, i))
        }
        if scored.isEmpty && q.count >= 4 {
            let qc = Array(q)
            for i in 0..<idx.english.count {
                let en = idx.english[i]
                guard en.first == q.first, abs(en.count - q.count) <= 1 else { continue }
                if withinOneEdit(Array(en), qc) { scored.append((6, i)) }
                if scored.count >= limit { break }
            }
        }
        scored.sort { $0.score != $1.score ? $0.score < $1.score : (idx.english[$0.index].count, $0.index) < (idx.english[$1.index].count, $1.index) }
        return scored.prefix(limit).map { idx.entries[$0.index] }
    }
}
