import Foundation

/// Demo state for App Store screenshots. Active only when the simulator
/// launches the app in the "app-store" screenshot scenario; in every other
/// launch (and in Release builds) `isActive` is false and nothing changes.
/// The sample translations come from the live translation service.
enum ScreenshotDemo {
    static let scenario = "app-store"

    static var isActive: Bool { RorkScreenshotMode.scenario == scenario }

    /// Tab to open first, from the screenshot target (translate, dictionary, history, settings).
    static var initialTab: AppTab? {
        guard isActive, let target = RorkScreenshotMode.target else { return nil }
        return AppTab(rawValue: target)
    }

    /// Sentence shown on the Translate screen; its translation is in `entries`.
    static let translateInput = "Good morning, how are you?"

    /// Marks first-run notes as done so no sheet covers the screen.
    static func prepareDefaults() {
        guard isActive else { return }
        let defaults = UserDefaults.standard
        defaults.set(true, forKey: "ai_consent_given")
        defaults.set(true, forKey: "whats_new_seen_v12")
    }

    /// History entries, newest first.
    static var entries: [SavedTranslation] {
        var items: [SavedTranslation] = [
            SavedTranslation(sourceText: "Good morning, how are you?", translatedText: "Zingsang pha, na dam hiam?", sourceLanguage: "english", targetLanguage: "zomi", confidence: 96, model: "demo"),
            SavedTranslation(sourceText: "Pasian in nang hong thupha pia ta hen.", translatedText: "May God bless you.", sourceLanguage: "zomi", targetLanguage: "english", confidence: 99, model: "demo"),
            SavedTranslation(sourceText: "Thank you for your help.", translatedText: "Nang hong huhna hangin ka lungdam hi.", sourceLanguage: "english", targetLanguage: "zomi", confidence: 98, model: "demo"),
            SavedTranslation(sourceText: "Where is the church?", translatedText: "Biakinn koi-ah om hiam?", sourceLanguage: "english", targetLanguage: "zomi", confidence: 98, model: "demo"),
            SavedTranslation(sourceText: "I love my family.", translatedText: "Ka innkuan ka it hi.", sourceLanguage: "english", targetLanguage: "zomi", confidence: 98, model: "demo"),
            SavedTranslation(sourceText: "What is your name?", translatedText: "Na min bang hiam?", sourceLanguage: "english", targetLanguage: "zomi", confidence: 99, model: "demo"),
        ]
        items[1].isFavorite = true
        items[2].isFavorite = true
        return items
    }
}
