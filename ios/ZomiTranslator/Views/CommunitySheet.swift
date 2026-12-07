import SwiftUI

/// What a report or suggestion is about.
struct CommunityTarget: Identifiable {
    enum Mode { case report, suggestWord }
    let id = UUID()
    let mode: Mode
    let sourceText: String
    let translatedText: String
    /// "zomi" or "english".
    let sourceLang: String
    let targetLang: String
}

/// Report a translation (with an optional better wording) or suggest a word.
/// Sends to the shared moderation queue; an editor checks it before anything changes.
struct CommunitySheet: View {
    let target: CommunityTarget
    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var better = ""
    @State private var note = ""
    @State private var zomiWord = ""
    @State private var englishWord = ""
    @State private var example = ""
    @State private var sending = false
    @State private var sent = false
    @State private var errorText: String?
    @FocusState private var focused: Bool

    private var colors: ThemeColors { theme.colors }
    private var betterLabel: String {
        target.targetLang == "zomi" ? L("Better Zomi (optional)") : L("Better translation (optional)")
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: true)
                if sent {
                    thanks
                        .transition(reduceMotion ? .opacity : .scale(scale: 0.9).combined(with: .opacity))
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            if target.mode == .report { reportFields } else { suggestFields }
                            if let errorText {
                                Text(errorText)
                                    .font(.subheadline)
                                    .foregroundStyle(colors.error)
                            }
                            sendButton
                            Text(L("An editor checks every suggestion before anything changes."))
                                .font(.footnote)
                                .foregroundStyle(colors.textMuted)
                        }
                        .padding(20)
                        .frame(maxWidth: 640)
                        .frame(maxWidth: .infinity)
                    }
                    .scrollDismissesKeyboard(.interactively)
                }
            }
            .navigationTitle(target.mode == .report ? L("Suggest a better translation") : L("Suggest a word"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Close")) { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .onAppear {
            if target.mode == .suggestWord {
                // The word the person looked up, on its own side.
                if target.sourceLang == "zomi" {
                    zomiWord = target.sourceText
                    englishWord = target.translatedText
                } else {
                    englishWord = target.sourceText
                    zomiWord = target.translatedText
                }
            }
        }
    }

    // MARK: - Report

    private var reportFields: some View {
        VStack(alignment: .leading, spacing: 14) {
            pairCard
            field(betterLabel, text: $better, prompt: L("Type how you would say it"), lines: 2...5)
            field(L("What is wrong?"), text: $note, prompt: L("You can also just tap Send to report it."), lines: 2...5)
        }
    }

    private var pairCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(target.sourceText)
                .font(.body)
                .foregroundStyle(colors.textSecondary)
                .lineLimit(4)
            Divider().overlay(colors.glassBorder)
            Text(target.translatedText)
                .font(.title3.weight(.medium))
                .foregroundStyle(colors.text)
                .lineLimit(6)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(colors.surface, in: .rect(cornerRadius: 14))
        .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1) }
    }

    // MARK: - Suggest a word

    private var suggestFields: some View {
        VStack(alignment: .leading, spacing: 14) {
            field("Zomi", text: $zomiWord, prompt: "", lines: 1...2)
            field(L("English"), text: $englishWord, prompt: "", lines: 1...2)
            field(L("Example (optional)"), text: $example, prompt: "", lines: 2...4)
        }
    }

    private func field(_ label: String, text: Binding<String>, prompt: String, lines: ClosedRange<Int>) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(colors.textSecondary)
            TextField(prompt, text: text, axis: .vertical)
                .font(.body)
                .foregroundStyle(colors.text)
                .lineLimit(lines)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled(true)
                .focused($focused)
                .padding(12)
                .frame(minHeight: 44)
                .background(colors.surface, in: .rect(cornerRadius: 12))
                .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(colors.glassBorder, lineWidth: 1) }
                .accessibilityLabel(label)
        }
    }

    private var canSend: Bool {
        if sending { return false }
        if target.mode == .suggestWord {
            return !zomiWord.trimmingCharacters(in: .whitespaces).isEmpty && !englishWord.trimmingCharacters(in: .whitespaces).isEmpty
        }
        return true
    }

    private var sendButton: some View {
        Button {
            Task { await send() }
        } label: {
            HStack(spacing: 8) {
                if sending { ProgressView().tint(ThemeColors.current.onPrimary) }
                Text(L("Send"))
                    .font(.body.weight(.semibold))
            }
            .foregroundStyle(ThemeColors.current.onPrimary)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(colors.primary.opacity(canSend ? 1 : 0.4), in: .rect(cornerRadius: 14))
        }
        .buttonStyle(PressableButtonStyle())
        .disabled(!canSend)
    }

    private var thanks: some View {
        VStack(spacing: 12) {
            Image(systemName: "checkmark.seal.fill")
                .font(.system(size: 44))
                .foregroundStyle(colors.success)
                .symbolEffect(.bounce, value: sent)
                .accessibilityHidden(true)
            Text(L("Thank you!"))
                .font(.title3.weight(.semibold))
                .foregroundStyle(colors.text)
            Text(L("You can follow it in My contributions."))
                .font(.subheadline)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(32)
    }

    private func send() async {
        focused = false
        sending = true
        errorText = nil
        defer { sending = false }
        do {
            switch target.mode {
            case .report:
                try await CommunityService.report(
                    sourceText: target.sourceText,
                    translatedText: target.translatedText,
                    sourceLang: target.sourceLang,
                    targetLang: target.targetLang,
                    reason: CommunityService.composeReason(better: better, note: note)
                )
            case .suggestWord:
                try await CommunityService.suggestWord(
                    zomi: zomiWord.trimmingCharacters(in: .whitespacesAndNewlines),
                    english: englishWord.trimmingCharacters(in: .whitespacesAndNewlines),
                    example: example.trimmingCharacters(in: .whitespacesAndNewlines)
                )
            }
            Haptics.success()
            withAnimation(reduceMotion ? nil : .spring(response: 0.4, dampingFraction: 0.75)) { sent = true }
            try? await Task.sleep(for: .seconds(1.6))
            dismiss()
        } catch {
            errorText = error.localizedDescription
        }
    }
}
