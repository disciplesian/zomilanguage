import SwiftUI

/// Learn word pool and topics from the bundled learn-words.json (exported from
/// the Expo app, every meaning from the verified dictionary). Card and quiz
/// builders match expo/lib/learnWords.ts.
nonisolated struct LearnTopic: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let label: String
    let color: String
}

nonisolated enum LearnLibrary {
    private struct Payload: Decodable {
        let topics: [LearnTopic]
        let words: [LearnWord]
    }

    private static let payload: Payload = {
        guard let url = Bundle.main.url(forResource: "learn-words", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Payload.self, from: data) else {
            return Payload(topics: [], words: [])
        }
        return decoded
    }()

    static var topics: [LearnTopic] { payload.topics }
    static var pool: [LearnWord] { payload.words }

    static func words(topic: String) -> [LearnWord] {
        pool.filter { $0.topic == topic }
    }

    static func topic(_ id: String?) -> LearnTopic? {
        topics.first { $0.id == id }
    }

    /// Cards due now (oldest first), then up to `newLimit` never-seen words.
    static func cardSession(words: [LearnWord], cards: [String: LearnCard], now: Int64, newLimit: Int, size: Int = 15) -> [LearnWord] {
        let due = words
            .filter { w in
                guard let c = cards[w.id] else { return false }
                return c.seen > 0 && c.due <= now
            }
            .sorted { (cards[$0.id]?.due ?? 0) < (cards[$1.id]?.due ?? 0) }
        let fresh = words.filter { (cards[$0.id]?.seen ?? 0) == 0 }.prefix(max(0, newLimit))
        return Array((due + fresh).prefix(size))
    }

    /// Cards to review now plus today's remaining new words (the "due" count).
    static func dueCount(cards: [String: LearnCard], now: Int64) -> Int {
        var due = 0
        var fresh = 0
        for w in pool {
            if let c = cards[w.id], c.seen > 0 {
                if c.due <= now { due += 1 }
            } else {
                fresh += 1
            }
        }
        return due + min(fresh, LearnRules.newCardsPerDay)
    }

    enum Direction: Sendable { case toEnglish, toZomi }

    struct Question: Identifiable, Sendable {
        let id = UUID()
        let word: LearnWord
        let direction: Direction
        let prompt: String
        let options: [String]
        let answer: String
    }

    /// 10 questions, 4 options each, alternating directions, no duplicate options.
    static func quiz(words: [LearnWord], count: Int = 10, distractors: [LearnWord]? = nil) -> [Question] {
        let others = distractors ?? pool
        return words.shuffled().prefix(count).enumerated().map { i, word in
            let direction: Direction = i % 2 == 0 ? .toEnglish : .toZomi
            let answer = direction == .toEnglish ? word.english : word.zomi
            let prompt = direction == .toEnglish ? word.zomi : word.english
            var used: Set<String> = [answer.lowercased()]
            let same = others.filter { $0.topic == word.topic && $0.id != word.id }.shuffled()
            let rest = others.filter { $0.topic != word.topic }.shuffled()
            var options = [answer]
            for w in same + rest {
                if options.count >= 4 { break }
                let v = direction == .toEnglish ? w.english : w.zomi
                // A word that shares the prompt ("lungdam" is thank, happy and glad)
                // would be a second right answer, so it is never a wrong choice.
                let shared = direction == .toEnglish ? w.zomi : w.english
                if shared.lowercased() == prompt.lowercased() { continue }
                if used.contains(v.lowercased()) { continue }
                used.insert(v.lowercased())
                options.append(v)
            }
            return Question(word: word, direction: direction, prompt: prompt, options: options.shuffled(), answer: answer)
        }
    }
}

extension Color {
    /// "#RRGGBB" → Color, falling back to the brand cyan.
    init(hexString: String) {
        let clean = hexString.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        self.init(hex: UInt(clean, radix: 16) ?? 0x00F0FF)
    }
}
