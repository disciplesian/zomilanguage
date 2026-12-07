import Foundation

/// Starter phrasebook from the bundled phrasebook.json (exported from the Expo
/// app). Zomi is present only where it comes from the trusted glossary; every
/// other phrase is translated on request through the verified-first engine.
nonisolated struct Phrase: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let english: String
    let zomi: String?
}

nonisolated struct PhraseTopic: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let name: String
    let blurb: String
    let color: String
    let phrases: [Phrase]

    var verifiedCount: Int { phrases.filter { $0.zomi != nil }.count }

    var symbol: String {
        switch id {
        case "greetings": "hand.wave.fill"
        case "christmas": "gift.fill"
        case "church": "building.columns.fill"
        case "family": "figure.2.and.child.holdinghands"
        case "travel": "bus.fill"
        case "food": "fork.knife"
        case "health": "heart.text.square.fill"
        case "numbers": "number"
        case "doctor": "stethoscope"
        case "school": "graduationcap.fill"
        case "government": "doc.text.fill"
        default: "text.bubble.fill"
        }
    }
}

nonisolated enum Phrasebook {
    private struct Payload: Decodable { let topics: [PhraseTopic] }

    static let topics: [PhraseTopic] = {
        guard let url = Bundle.main.url(forResource: "phrasebook", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Payload.self, from: data) else { return [] }
        return decoded.topics
    }()
}
