import Foundation

/// Word of the day from the bundled learn-words.json. Same pick as the other
/// apps and the website: pool[(daysSince2024-01-01 * 37) % count], counted on
/// the local calendar date, so every device shows the same word on the same day.
/// (The widget has an identical copy of this file in its own folder.)
nonisolated struct LearnWord: Codable, Hashable, Sendable {
    let id: String
    let english: String
    let zomi: String
    let pos: String?
    let topic: String?
}

nonisolated enum WordOfDay {
    private struct Pool: Decodable {
        let stride: Int?
        let words: [LearnWord]
    }

    private static let pool: (words: [LearnWord], stride: Int) = {
        guard let url = Bundle.main.url(forResource: "learn-words", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Pool.self, from: data) else { return ([], 37) }
        return (decoded.words, decoded.stride ?? 37)
    }()

    static func dayIndex(for date: Date) -> Int {
        let local = Calendar.current.dateComponents([.year, .month, .day], from: date)
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(identifier: "UTC") ?? .gmt
        guard let day = utc.date(from: local),
              let epoch = utc.date(from: DateComponents(year: 2024, month: 1, day: 1)) else { return 0 }
        return utc.dateComponents([.day], from: epoch, to: day).day ?? 0
    }

    static func word(for date: Date = .now) -> LearnWord? {
        let words = pool.words
        guard !words.isEmpty else { return nil }
        let n = words.count
        let i = ((dayIndex(for: date) * pool.stride) % n + n) % n
        return words[i]
    }
}
