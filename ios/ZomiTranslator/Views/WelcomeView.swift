import SwiftUI

/// First-launch welcome. Agreeing here covers the AI translation notice,
/// which now lives in the Terms of Use and the Privacy Policy.
struct WelcomeView: View {
    var onContinue: () -> Void

    @Environment(ThemeManager.self) private var theme
    @State private var showTerms = false
    @State private var showPrivacy = false

    var body: some View {
        let colors = theme.colors
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: colors.isDark)
                if theme.decorations.showsTreeAndSnow {
                    SnowfallView(flakeCount: 24)
                }
                ScrollView {
                    VStack(spacing: 24) {
                        Image("ZomiLogoFull")
                            .resizable()
                            .scaledToFit()
                            .frame(maxWidth: 240)
                            .clipShape(.rect(cornerRadius: 28))
                            .shadow(color: .black.opacity(0.08), radius: 18, y: 8)
                            .accessibilityLabel(L("Zomi Translator"))
                            .padding(.top, 36)

                        VStack(spacing: 8) {
                            Text(L("Zomi Translator"))
                                .scaledFont(size: 28, weight: .semibold)
                                .foregroundStyle(colors.text)
                            Text(L("Zomi ⇄ English"))
                                .scaledFont(size: 17)
                                .foregroundStyle(colors.textSecondary)
                        }

                        VStack(alignment: .leading, spacing: 14) {
                            row("text.bubble", L("Translate"), L("Words and sentences, both ways."))
                            row("book", L("Dictionary"), L("Verified meanings, even offline."))
                            row("graduationcap", L("Learn"), L("Flashcards, quizzes and phrases."))
                        }
                        .padding(18)
                        .background(colors.card, in: .rect(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(colors.glassBorder, lineWidth: 1))
                    }
                    .padding(.horizontal, 24)
                    .frame(maxWidth: 520)
                    .frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 12) {
                    Button {
                        Haptics.light()
                        onContinue()
                    } label: {
                        Text(L("Get started"))
                            .scaledFont(size: 16, weight: .semibold)
                            .frame(maxWidth: .infinity, minHeight: 52)
                            .foregroundStyle(colors.onPrimary)
                            .background(colors.primary, in: .rect(cornerRadius: 14))
                    }
                    .buttonStyle(PressableButtonStyle())

                    VStack(spacing: 2) {
                        Text(L("By continuing you agree to the"))
                        HStack(spacing: 4) {
                            Button(L("Terms of Use")) { showTerms = true }
                            Text(L("and"))
                            Button(L("Privacy Policy")) { showPrivacy = true }
                        }
                    }
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textMuted)
                    .tint(colors.primary)
                }
                .padding(.horizontal, 24)
                .padding(.top, 12)
                .padding(.bottom, 8)
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity)
                .background(colors.background.opacity(0.94))
            }
            .navigationDestination(isPresented: $showTerms) { TermsView() }
            .navigationDestination(isPresented: $showPrivacy) { PrivacyView() }
            .toolbar(.hidden, for: .navigationBar)
        }
    }

    private func row(_ icon: String, _ title: String, _ detail: String) -> some View {
        let colors = theme.colors
        return HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .medium))
                .foregroundStyle(colors.primary)
                .frame(width: 28)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).scaledFont(size: 15, weight: .semibold).foregroundStyle(colors.text)
                Text(detail).scaledFont(size: 13).foregroundStyle(colors.textSecondary)
            }
            Spacer(minLength: 0)
        }
    }
}
