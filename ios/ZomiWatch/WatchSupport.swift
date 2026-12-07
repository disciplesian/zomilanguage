import SwiftUI
import AVFoundation
import WatchKit

/// Night-sky palette shared with the iPhone app and widgets.
enum WatchPalette {
    static let skyTop = Color(red: 0.043, green: 0.063, blue: 0.125)      // #0B1020
    static let skyBottom = Color(red: 0.075, green: 0.110, blue: 0.220)   // #131C38
    static let cyan = Color(red: 0.0, green: 0.941, blue: 1.0)            // #00F0FF
    static let mint = Color(red: 0.302, green: 0.910, blue: 0.761)        // #4DE8C2
    static let amber = Color(red: 1.0, green: 0.776, blue: 0.341)         // #FFC657
    static let card = Color.white.opacity(0.08)
    static let secondary = Color.white.opacity(0.68)

    static var sky: some View {
        ZStack {
            LinearGradient(colors: [skyTop, skyBottom], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [cyan.opacity(0.18), .clear], center: .topTrailing, startRadius: 0, endRadius: 140)
        }
        .ignoresSafeArea()
    }
}

/// One lookup the user asked for; drives navigation and recent items.
nonisolated struct Lookup: Codable, Hashable, Sendable {
    let text: String
    let zomiToEnglish: Bool
}

/// Last lookups, kept on the watch only.
enum RecentLookups {
    private static let key = "watch_recent_lookups"
    private static let maxCount = 8

    static func load() -> [Lookup] {
        guard let data = UserDefaults.standard.data(forKey: key),
              let list = try? JSONDecoder().decode([Lookup].self, from: data) else { return [] }
        return list
    }

    static func add(_ lookup: Lookup) {
        var list = load().filter { DictionaryData.fold($0.text) != DictionaryData.fold(lookup.text) }
        list.insert(lookup, at: 0)
        if list.count > maxCount { list = Array(list.prefix(maxCount)) }
        if let data = try? JSONEncoder().encode(list) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: key)
    }
}

/// Reads English aloud (there is no Zomi voice yet).
enum WatchSpeaker {
    private static let synthesizer = AVSpeechSynthesizer()

    static func speakEnglish(_ text: String) {
        synthesizer.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 0.95
        synthesizer.speak(utterance)
    }
}

enum WatchHaptics {
    static func tap() { WKInterfaceDevice.current().play(.click) }
    static func success() { WKInterfaceDevice.current().play(.success) }
    static func failure() { WKInterfaceDevice.current().play(.failure) }
}

/// "Verified" or "AI" label on every result.
struct SourceBadge: View {
    let source: ResultSource

    var body: some View {
        let verified = source == .verified
        Label(verified ? L("Verified") : L("AI"), systemImage: verified ? "checkmark.seal.fill" : "sparkles")
            .font(.system(size: 12, weight: .medium))
            .foregroundStyle(verified ? WatchPalette.mint : WatchPalette.amber)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background((verified ? WatchPalette.mint : WatchPalette.amber).opacity(0.16), in: Capsule())
            .accessibilityElement(children: .combine)
    }
}
