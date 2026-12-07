import Foundation

/// Interface language for the watch (same keys and labels as the iPhone app).
/// The watch keeps its own setting; the labels come from the same shared
/// ui-strings.json, copied in by expo/scripts/sync-native-ui-strings.ts.
nonisolated enum UiLanguage: String, CaseIterable, Sendable {
    case english = "en"
    case zomi = "zo"

    static let storageKey = "ui_language"

    static var current: UiLanguage {
        UiLanguage(rawValue: UserDefaults.standard.string(forKey: storageKey) ?? "") ?? .english
    }
}

nonisolated enum UiStrings {
    static let zomi: [String: String] = {
        guard let url = Bundle.main.url(forResource: "ui-strings", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let map = try? JSONDecoder().decode([String: String].self, from: data) else { return [:] }
        return map
    }()
}

/// Returns the interface string in the chosen language, falling back to English.
nonisolated func L(_ english: String) -> String {
    guard UiLanguage.current == .zomi, let value = UiStrings.zomi[english], !value.isEmpty else { return english }
    return value
}
