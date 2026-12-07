import SwiftUI

/// Speak instead of typing. English is recognised on the phone; Zomi speech
/// goes through the service and is labelled Beta. The translation starts as
/// soon as you stop speaking.
struct VoiceInputView: View {
    /// "english" or "zomi" — the language the person will speak.
    let sourceLanguage: String
    /// Called with the finished text; the sheet closes itself.
    let onFinal: (String) -> Void

    @Environment(ThemeManager.self) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dismiss) private var dismiss
    @State private var recorder = SpeechRecorder()

    private var colors: ThemeColors { theme.colors }
    private var isZomi: Bool { sourceLanguage == "zomi" }
    private var isListening: Bool { recorder.state == .listening }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true, showOrbs: true)
            VStack(spacing: 28) {
                header
                meter
                transcriptArea
                controls
            }
            .padding(24)
        }
        .presentationDetents([.large])
        .onDisappear { recorder.cancel() }
    }

    private var header: some View {
        VStack(spacing: 8) {
            Text(isZomi ? L("Speak in Zomi") : L("Speak in English"))
                .scaledFont(size: 22, weight: .semibold)
                .foregroundStyle(colors.text)
            if isZomi {
                HStack(spacing: 6) {
                    Text(L("Zomi speech is new"))
                        .scaledFont(size: 13, weight: .medium)
                        .foregroundStyle(colors.warning)
                    Text("Beta")
                        .scaledFont(size: 12, weight: .semibold)
                        .foregroundStyle(ThemeColors.current.onPrimary)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(colors.warning, in: Capsule())
                }
            } else {
                Text(L("Recognised on your phone. Nothing is uploaded."))
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textSecondary)
            }
        }
        .multilineTextAlignment(.center)
    }

    private var meter: some View {
        ZStack {
            Circle()
                .strokeBorder(colors.glassBorder, lineWidth: 1)
            Circle()
                .fill(colors.glassCyan)
                .scaleEffect(isListening ? 0.9 + recorder.level * 0.35 : 0.9)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.08), value: recorder.level)
            Image(systemName: "waveform")
                .font(.system(size: 34, weight: .medium))
                .foregroundStyle(colors.primary)
        }
        .frame(width: 150, height: 150)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var transcriptArea: some View {
        Group {
            if let failure = failureMessage {
                VStack(spacing: 12) {
                    Text(failure)
                        .scaledFont(size: 15, weight: .medium)
                        .foregroundStyle(colors.textSecondary)
                        .multilineTextAlignment(.center)
                    if failure == L("Microphone access is off. Turn it on in Settings.")
                        || failure == L("Speech recognition is off. Turn it on in Settings.") {
                        Button(L("Open Settings")) {
                            if let url = URL(string: UIApplication.openSettingsURLString) {
                                UIApplication.shared.open(url)
                            }
                        }
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(ThemeColors.current.onPrimary)
                        .padding(.horizontal, 22)
                        .frame(minHeight: 44)
                        .background(colors.primary, in: Capsule())
                        .buttonStyle(PressableButtonStyle())
                    }
                }
            } else if !recorder.transcript.isEmpty {
                Text(recorder.transcript)
                    .scaledFont(size: 20, weight: .medium)
                    .foregroundStyle(colors.text)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 8)
            } else if recorder.state == .processing {
                TypingDotsIndicator(color: colors.accent, dotSize: 8)
            } else {
                Text(L("Tap the microphone and speak"))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textMuted)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 90)
    }

    private var controls: some View {
        HStack(spacing: 18) {
            Button {
                Haptics.medium()
                recorder.cancel()
                dismiss()
            } label: {
                Text(L("Cancel"))
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(colors.text)
                    .frame(minWidth: 110, minHeight: 48)
                    .background(colors.surface, in: Capsule())
                    .overlay { Capsule().strokeBorder(colors.glassBorder, lineWidth: 1) }
            }
            .buttonStyle(PressableButtonStyle())
            .accessibilityLabel(L("Cancel"))

            Button {
                Haptics.medium()
                if isListening {
                    recorder.stop()
                } else {
                    start()
                }
            } label: {
                Image(systemName: isListening ? "stop.fill" : "mic.fill")
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(ThemeColors.current.onPrimary)
                    .frame(width: 72, height: 72)
                    .background(
                        LinearGradient(
                            colors: [ThemeColors.current.primary, ThemeColors.current.tertiary],
                            startPoint: .topLeading, endPoint: .bottomTrailing
                        ),
                        in: Circle()
                    )
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(recorder.state == .processing)
            .accessibilityLabel(isListening ? L("Stop") : L("Speak"))
        }
    }

    private var failureMessage: String? {
        guard case .failed(let code) = recorder.state else { return nil }
        switch code {
        case "mic_denied": return L("Microphone access is off. Turn it on in Settings.")
        case "speech_denied": return L("Speech recognition is off. Turn it on in Settings.")
        case "no_speech": return L("Nothing was heard. Try again, a little closer to the phone.")
        case "rate_limited": return L("You've tried a lot just now. Please wait a minute.")
        case "blocked": return L("This device can't use translation right now.")
        default: return L("That didn't work. Please try again.")
        }
    }

    private func start() {
        Task {
            let ok = await recorder.start(kind: isZomi ? .zomiBeta : .english)
            guard ok else { return }
            recorder.onFinal = { text in
                onFinal(text)
                dismiss()
            }
        }
    }
}
