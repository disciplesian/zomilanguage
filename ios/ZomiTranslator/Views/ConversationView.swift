import SwiftUI

/// Face-to-face conversation: the screen splits in two, the top half turned
/// to face the other person. One side speaks Zomi, the other English; each
/// translation appears on both halves and is read aloud.
struct ConversationView: View {
    /// Called for each finished exchange so it can be saved to history.
    let onSaveTurn: ((_ sourceText: String, _ translatedText: String, _ sourceLang: String, _ targetLang: String, _ source: ResultSource) -> Void)?

    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// False when the bottom half speaks English instead.
    @State private var bottomSpeaksZomi = true
    @State private var bottom = SideState()
    @State private var top = SideState()
    @State private var recorder = SpeechRecorder()
    /// Which side is listening.
    @State private var activeSide: ActiveSide?
    @State private var showSavedNote = false

    struct SideState: Equatable {
        var heard = ""
        var translation = ""
        var sourceKind: ResultSource?
        var error: String?
    }

    enum ActiveSide: Equatable {
        case bottom, top
    }

    private var colors: ThemeColors { theme.colors }
    private var bottomLang: String { bottomSpeaksZomi ? "zomi" : "english" }
    private var topLang: String { bottomSpeaksZomi ? "english" : "zomi" }
    private var isListening: Bool { activeSide != nil && recorder.state == .listening }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 0) {
                sidePane(
                    state: top,
                    language: topLang,
                    isOwnSide: false,
                    listening: activeSide == .top && isListening
                )
                .rotationEffect(.degrees(180))
                .frame(maxHeight: .infinity)

                divider

                sidePane(
                    state: bottom,
                    language: bottomLang,
                    isOwnSide: true,
                    listening: activeSide == .bottom && isListening
                )
                .frame(maxHeight: .infinity)
            }
            .preferredColorScheme(.dark)

            if showSavedNote {
                savedNote
            }
        }
        .onDisappear { recorder.cancel() }
    }

    private var divider: some View {
        HStack(spacing: 14) {
            Button {
                Haptics.light()
                withAnimation(reduceMotion ? nil : .snappy(duration: 0.25)) {
                    bottomSpeaksZomi.toggle()
                    bottom = SideState()
                    top = SideState()
                }
            } label: {
                Image(systemName: "arrow.left.arrow.right")
                    .font(.body.weight(.bold))
                    .foregroundStyle(ThemeColors.current.onPrimary)
                    .frame(width: 44, height: 44)
                    .background(ThemeColors.current.primary, in: Circle())
            }
            .buttonStyle(PressableButtonStyle())
            .accessibilityLabel(L("Swap languages"))

            Button {
                Haptics.success()
                saveTurns()
            } label: {
                Image(systemName: "tray.and.arrow.down")
                    .font(.body)
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(.white.opacity(0.15), in: Circle())
            }
            .buttonStyle(PressableButtonStyle())
            .accessibilityLabel(L("Save to history"))
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 10)
        .background(ThemeColors.current.onPrimary)
    }

    private var savedNote: some View {
        VStack {
            Spacer()
            Text(L("Saved to history"))
                .scaledFont(size: 15, weight: .semibold)
                .foregroundStyle(ThemeColors.current.onPrimary)
                .padding(.horizontal, 18)
                .padding(.vertical, 10)
                .background(colors.success, in: Capsule())
                .padding(.bottom, 28)
        }
        .allowsHitTesting(false)
        .task {
            try? await Task.sleep(for: .seconds(1.6))
            showSavedNote = false
        }
    }

    // MARK: - One half

    private func sidePane(state: SideState, language: String, isOwnSide: Bool, listening: Bool) -> some View {
        let isZomi = language == "zomi"
        return ZStack {
            LinearGradient(
                colors: [Color(hex: 0x1A1F38), Color(hex: 0x232A47)],
                startPoint: .top, endPoint: .bottom
            )
            .ignoresSafeArea()

            VStack(spacing: 16) {
                HStack(spacing: 8) {
                    Text(language == "zomi" ? "Zomi" : "English")
                        .scaledFont(size: 13, weight: .semibold)
                        .tracking(0.5)
                        .textCase(.uppercase)
                        .foregroundStyle(isZomi ? ThemeColors.current.primary : ThemeColors.current.successLight)
                    if isZomi {
                        Text("Beta")
                            .scaledFont(size: 12, weight: .semibold)
                            .foregroundStyle(ThemeColors.current.onPrimary)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(colors.warning, in: Capsule())
                    }
                }
                .padding(.top, 18)

                // The translation for the person reading this half is big.
                VStack(spacing: 8) {
                    if let error = state.error {
                        Text(error)
                            .scaledFont(size: 15, weight: .medium)
                            .foregroundStyle(ThemeColors.current.accent)
                            .multilineTextAlignment(.center)
                    } else if !state.translation.isEmpty {
                        HStack(spacing: 8) {
                            Text(state.translation)
                                .scaledFont(size: 24, weight: .medium)
                                .foregroundStyle(.white)
                                .multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true)
                            if let sourceKind = state.sourceKind {
                                SourceBadge(source: sourceKind)
                            }
                        }
                    } else if !state.heard.isEmpty {
                        Text(state.heard)
                            .scaledFont(size: 17)
                            .foregroundStyle(.white.opacity(0.75))
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                    } else {
                        Text(isOwnSide
                            ? L("Tap the microphone and speak")
                            : L("Their words appear here in your language."))
                            .scaledFont(size: 15)
                            .foregroundStyle(.white.opacity(0.55))
                            .multilineTextAlignment(.center)
                    }
                }
                .padding(.horizontal, 24)
                .frame(maxWidth: .infinity)

                Spacer(minLength: 0)

                micButton(language: language, listening: listening)
                    .padding(.bottom, 24)
            }
        }
    }

    private func micButton(language: String, listening: Bool) -> some View {
        Button {
            Haptics.medium()
            if listening {
                recorder.stop()
            } else {
                startListening(language: language)
            }
        } label: {
            ZStack {
                Circle()
                    .fill(listening ? ThemeColors.current.error : ThemeColors.current.primary)
                    .frame(width: 72, height: 72)
                    .opacity(listening ? 0.9 : 1)
                if listening {
                    Circle()
                        .strokeBorder(ThemeColors.current.error.opacity(0.5), lineWidth: 2)
                        .frame(width: 72 + CGFloat(recorder.level) * 26, height: 72 + CGFloat(recorder.level) * 26)
                }
                Image(systemName: listening ? "stop.fill" : "mic.fill")
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(ThemeColors.current.onPrimary)
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.1), value: recorder.level)
        }
        .buttonStyle(PressableButtonStyle())
        .disabled(recorder.state == .processing)
        .accessibilityLabel(listening ? L("Stop") : L("Speak"))
    }

    // MARK: - Listening and translating

    private func startListening(language: String) {
        // Only one side listens at a time; the other's state is kept.
        activeSide = language == bottomLang ? .bottom : .top
        Task {
            let ok = await recorder.start(kind: language == "zomi" ? .zomiBeta : .english)
            guard ok else { return }
            recorder.onFinal = { text in
                self.handleHeard(text, language: language)
            }
        }
    }

    private func handleHeard(_ text: String, language: String) {
        recorder.cancel()
        activeSide = nil
        guard !text.isEmpty else { return }
        let toLang = language == "zomi" ? "english" : "zomi"
        Task {
            var finished: (text: String, source: ResultSource)? = nil
            for await event in TranslationService.shared.stream(
                text: text,
                sourceLanguage: language,
                targetLanguage: toLang,
                extraGlossary: [:]
            ) {
                switch event {
                case .done(let translated, _, _, _, let info):
                    finished = (translated, info.source)
                case .failure(let message):
                    finished = nil
                    setSide(language: language) { $0.error = ConversationView.message(for: message) }
                default:
                    break
                }
            }
            guard let result = finished else { return }
            setSide(language: language) {
                $0.heard = text
                $0.translation = result.text
                $0.sourceKind = result.source
                $0.error = nil
            }
            // The other person hears the translation.
            if toLang == "english" {
                Speaker.speakEnglish(result.text)
            }
        }
    }

    private func setSide(language: String, _ update: (inout SideState) -> Void) {
        if language == bottomLang {
            update(&bottom)
        } else {
            update(&top)
        }
    }

    /// Saves the most recent exchange to history.
    private func saveTurns() {
        let exchange: (sourceText: String, translatedText: String, sourceLang: String, targetLang: String, source: ResultSource)?
        if !bottom.heard.isEmpty && !top.translation.isEmpty {
            exchange = (bottom.heard, top.translation, bottomLang, topLang, bottom.sourceKind ?? .ai)
        } else if !top.heard.isEmpty && !bottom.translation.isEmpty {
            exchange = (top.heard, bottom.translation, topLang, bottomLang, top.sourceKind ?? .ai)
        } else {
            exchange = nil
        }
        guard let exchange else { return }
        onSaveTurn?(exchange.sourceText, exchange.translatedText, exchange.sourceLang, exchange.targetLang, exchange.source)
        showSavedNote = true
    }

    private static func message(for code: String) -> String {
        switch code {
        case "rate_limited":
            return L("You've tried a lot just now. Please wait a minute.")
        case "word_limit_reached":
            return L("Free today: you've used your words. Sign in for unlimited translation.")
        case "blocked":
            return L("This device can't use translation right now.")
        default:
            return L("That didn't work. Please try again.")
        }
    }
}
