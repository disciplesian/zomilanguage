import AppIntents
import Foundation

/// Which way to translate, for Siri and Shortcuts.
enum TranslateDirection: String, AppEnum {
    case zomiToEnglish
    case englishToZomi

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Direction"
    static let caseDisplayRepresentations: [TranslateDirection: DisplayRepresentation] = [
        .zomiToEnglish: "Zomi to English",
        .englishToZomi: "English to Zomi",
    ]
}

/// Translate with the same engine as the app: the verified dictionary first,
/// AI only for what it doesn't have. The answer always says which one it was.
struct TranslateIntent: AppIntent {
    static let title: LocalizedStringResource = "Translate with Zomi"
    static let description = IntentDescription("Translate between Zomi and English. Dictionary words are answered on your phone.")

    @Parameter(title: "Text", requestValueDialog: "What should I translate?")
    var text: String

    @Parameter(title: "Direction", default: .zomiToEnglish)
    var direction: TranslateDirection

    static var parameterSummary: some ParameterSummary {
        Summary("Translate \(\.$text) from \(\.$direction)")
    }

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let input = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(500))
        guard !input.isEmpty else {
            return .result(value: "", dialog: "There was nothing to translate.")
        }
        let zomiToEnglish = direction == .zomiToEnglish

        // 1. Verified dictionary, on the phone, no network.
        if let hit = DictionaryData.instantTranslation(input, zomiToEnglish: zomiToEnglish) {
            return .result(value: hit.text, dialog: "\(hit.text) (verified)")
        }

        // 2. The shared engine. Sentences go to the AI only after the person agreed in the app.
        guard UserDefaults.standard.bool(forKey: "ai_consent_given") else {
            throw TranslateIntentError.needsConsent
        }
        var output = ""
        var source: ResultSource = .ai
        for await event in TranslationService.shared.stream(
            text: input,
            sourceLanguage: zomiToEnglish ? "zomi" : "english",
            targetLanguage: zomiToEnglish ? "english" : "zomi",
            extraGlossary: [:]
        ) {
            switch event {
            case .delta(let chunk):
                output += chunk
            case .done(let final, _, _, _, let info):
                output = final
                source = info.source
            case .failure:
                throw TranslateIntentError.failed
            default:
                break
            }
        }
        let result = output.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !result.isEmpty else { throw TranslateIntentError.failed }
        let label = source == .verified ? "verified" : "by AI, not yet verified"
        return .result(value: result, dialog: "\(result) (\(label))")
    }
}

enum TranslateIntentError: Error, CustomLocalizedStringResourceConvertible {
    case needsConsent
    case failed

    var localizedStringResource: LocalizedStringResource {
        switch self {
        case .needsConsent: "That isn't in the dictionary. Open Zomi Translator once and agree to AI translation to translate sentences."
        case .failed: "Zomi Translator couldn't translate that right now. Please try again."
        }
    }
}

/// Today's word, the same one the widget and the other apps show.
struct WordOfDayIntent: AppIntent {
    static let title: LocalizedStringResource = "Zomi word of the day"
    static let description = IntentDescription("Hear today's Zomi word and its meaning.")

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        guard let word = WordOfDay.word() else {
            return .result(value: "", dialog: "There's no word today.")
        }
        return .result(value: word.zomi, dialog: "Today's Zomi word is \(word.zomi). It means \(word.english).")
    }
}

/// Opens the app on the dictionary.
struct OpenDictionaryIntent: AppIntent {
    static let title: LocalizedStringResource = "Open the Zomi dictionary"
    static let openAppWhenRun = true

    func perform() async throws -> some IntentResult {
        await MainActor.run { AppRouter.shared.open(.dictionary, focus: true) }
        return .result()
    }
}

struct ZomiShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: TranslateIntent(),
            phrases: [
                "Translate with \(.applicationName)",
                "Translate in \(.applicationName)",
                "\(.applicationName) translate",
            ],
            shortTitle: "Translate",
            systemImageName: "character.bubble"
        )
        AppShortcut(
            intent: WordOfDayIntent(),
            phrases: [
                "\(.applicationName) word of the day",
                "What's the word of the day in \(.applicationName)",
            ],
            shortTitle: "Word of the day",
            systemImageName: "sparkles"
        )
        AppShortcut(
            intent: OpenDictionaryIntent(),
            phrases: [
                "Open the dictionary in \(.applicationName)",
                "Look up a word in \(.applicationName)",
            ],
            shortTitle: "Dictionary",
            systemImageName: "book"
        )
    }
}
