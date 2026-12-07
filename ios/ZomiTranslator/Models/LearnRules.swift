import Foundation

/// Learn tab progress, ported line for line from expo/backend/learnRules.ts so
/// a phone, the website and the server merge the same way. Times are
/// milliseconds since 1970, like the other apps.
nonisolated struct LearnCard: Codable, Hashable, Sendable {
    var box: Int
    var due: Int64
    var seen: Int
    var correct: Int
    var updatedAt: Int64

    init(box: Int, due: Int64, seen: Int, correct: Int, updatedAt: Int64) {
        self.box = box
        self.due = due
        self.seen = seen
        self.correct = correct
        self.updatedAt = updatedAt
    }
}

nonisolated struct LearnProgress: Codable, Equatable, Sendable {
    var cards: [String: LearnCard] = [:]
    var days: [String: Int] = [:]
    var xp: Int = 0
    var best: Int = 0
    var quizBest: Int = 0

    static let empty = LearnProgress()
}

nonisolated enum LearnRules {
    static let maxCards = 1500
    static let maxDays = 120
    static let boxDays = [0, 1, 3, 7, 14, 30]
    static var maxBox: Int { boxDays.count - 1 }
    static let dailyGoalXp = 20
    static let newCardsPerDay = 10

    private static let maxKey = 120
    private static let maxDayXp = 10_000
    private static let minute: Int64 = 60_000
    private static let day: Int64 = 86_400_000

    static func nowMs() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }

    private static func int(_ v: Any?, _ lo: Double, _ hi: Double) -> Double {
        guard let n = v as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return 0 }
        let d = n.doubleValue
        guard d.isFinite else { return 0 }
        return max(lo, min(hi, d.rounded()))
    }

    private static let maxSafe = 9_007_199_254_740_991.0

    private static func isDay(_ s: String) -> Bool {
        guard s.count == 10, s.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return false }
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: s) != nil
    }

    /// Cleans anything that came from JSON (the server, an old local copy).
    static func sanitize(_ input: Any?) -> LearnProgress {
        guard let raw = input as? [String: Any] else { return .empty }
        var cardList: [(String, LearnCard)] = []
        if let cards = raw["cards"] as? [String: Any] {
            for (key, value) in cards {
                guard !key.isEmpty, key.count <= maxKey, let c = value as? [String: Any] else { continue }
                let seen = Int(int(c["seen"], 0, 100_000))
                cardList.append((key, LearnCard(
                    box: Int(int(c["box"], 0, Double(maxBox))),
                    due: Int64(int(c["due"], 0, maxSafe)),
                    seen: seen,
                    correct: min(seen, Int(int(c["correct"], 0, 100_000))),
                    updatedAt: Int64(int(c["updatedAt"], 0, maxSafe))
                )))
            }
        }
        cardList.sort { $0.1.updatedAt > $1.1.updatedAt }
        var cards: [String: LearnCard] = [:]
        for (k, v) in cardList.prefix(maxCards) { cards[k] = v }

        var dayList: [(String, Int)] = []
        if let days = raw["days"] as? [String: Any] {
            for (d, value) in days where isDay(d) {
                let xp = Int(int(value, 0, Double(maxDayXp)))
                if xp > 0 { dayList.append((d, xp)) }
            }
        }
        dayList.sort { $0.0 > $1.0 }
        var days: [String: Int] = [:]
        for (k, v) in dayList.prefix(maxDays) { days[k] = v }

        return LearnProgress(
            cards: cards,
            days: days,
            xp: Int(int(raw["xp"], 0, 100_000_000)),
            best: Int(int(raw["best"], 0, 100_000)),
            quizBest: Int(int(raw["quizBest"], 0, 1000))
        )
    }

    static func sanitize(_ p: LearnProgress) -> LearnProgress {
        sanitize(jsonObject(p))
    }

    /// Round-trips through JSON so typed values are checked exactly like the server's.
    static func jsonObject(_ p: LearnProgress) -> Any? {
        guard let data = try? JSONEncoder().encode(p) else { return nil }
        return try? JSONSerialization.jsonObject(with: data)
    }

    /// Joins two copies (phone and server). Same result either way round.
    static func merge(_ a: LearnProgress, _ b: LearnProgress) -> LearnProgress {
        var cards = a.cards
        for (key, card) in b.cards {
            if let mine = cards[key] {
                let takes = card.updatedAt > mine.updatedAt
                    || (card.updatedAt == mine.updatedAt && (card.seen > mine.seen || (card.seen == mine.seen && card.box > mine.box)))
                if takes { cards[key] = card }
            } else {
                cards[key] = card
            }
        }
        var days = a.days
        for (d, xp) in b.days { days[d] = max(days[d] ?? 0, xp) }
        return sanitize(LearnProgress(
            cards: cards, days: days,
            xp: max(a.xp, b.xp), best: max(a.best, b.best), quizBest: max(a.quizBest, b.quizBest)
        ))
    }

    private static func shiftDay(_ d: String, by: Int) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        guard let date = f.date(from: d) else { return d }
        return f.string(from: date.addingTimeInterval(Double(by) * 86_400))
    }

    /// Days practised in a row, ending today (or yesterday, until today ends).
    static func streak(_ days: [String: Int], today: String) -> Int {
        var cursor = (days[today] ?? 0) > 0 ? today : shiftDay(today, by: -1)
        var count = 0
        while (days[cursor] ?? 0) > 0 {
            count += 1
            cursor = shiftDay(cursor, by: -1)
        }
        return count
    }

    /// Moves a flashcard after an answer (Leitner boxes).
    static func review(_ card: LearnCard?, correct: Bool, now: Int64) -> LearnCard {
        let prev = card ?? LearnCard(box: 0, due: 0, seen: 0, correct: 0, updatedAt: 0)
        let box = correct ? min(maxBox, prev.box + 1) : 0
        return LearnCard(
            box: box,
            due: correct ? now + Int64(boxDays[box]) * day : now + 10 * minute,
            seen: prev.seen + 1,
            correct: prev.correct + (correct ? 1 : 0),
            updatedAt: now
        )
    }

    /// The person's local calendar day, "YYYY-MM-DD".
    static func localDay(_ date: Date = .now) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 2024, c.month ?? 1, c.day ?? 1)
    }

    /// The last seven local days, oldest first (for the streak dots).
    static func lastWeek(_ date: Date = .now) -> [Date] {
        (0..<7).reversed().compactMap { Calendar.current.date(byAdding: .day, value: -$0, to: date) }
    }
}
