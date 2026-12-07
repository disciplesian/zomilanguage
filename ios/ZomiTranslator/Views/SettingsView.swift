import SwiftUI

/// Settings: account, learning guides, help, legal pages (all in-app and
/// readable offline), and data controls.
struct SettingsView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(TranslationStore.self) private var translations
    @Environment(\.horizontalSizeClass) private var sizeClass

    @State private var showResetConfirm = false
    @State private var showResetDone = false
    @AppStorage(UiLanguage.storageKey) private var uiLanguage: String = UiLanguage.english.rawValue

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true, showOrbs: true)

            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    header

                    section("Interface language") {
                        VStack(alignment: .leading, spacing: 10) {
                            Picker(L("Interface language"), selection: $uiLanguage) {
                                ForEach(UiLanguage.allCases, id: \.rawValue) { language in
                                    Text(language.displayName).tag(language.rawValue)
                                }
                            }
                            .pickerStyle(.segmented)
                            .sensoryFeedback(.selection, trigger: uiLanguage)
                            Text(L("Menus and buttons only. Translation direction is unchanged."))
                                .font(.footnote)
                                .foregroundStyle(colors.textMuted)
                                .padding(.horizontal, 4)
                        }
                    }

                    section("Appearance") {
                        GlassCard(padding: 0, colors: colors, isDark: true) {
                            NavigationLink { AppearanceView() } label: {
                                settingsRow(icon: theme.isChristmasSeason ? "tree" : "paintpalette", tint: colors.primary, background: colors.primary.opacity(0.12), title: "Theme")
                            }
                        }
                    }

                    section("Account") {
                        AccountCard()
                        GlassCard(padding: 0, colors: colors, isDark: true) {
                            NavigationLink { AdminConsoleView() } label: {
                                settingsRow(icon: "shield", tint: colors.primary, background: colors.primary.opacity(0.12), title: "Admin console")
                            }
                        }
                    }

                    section("Learn") {
                        GlassCard(padding: 0, colors: colors, isDark: true) {
                            VStack(spacing: 0) {
                                NavigationLink { TranslationTipsView() } label: {
                                    settingsRow(icon: "lightbulb", tint: colors.accent, background: colors.glassYellow, title: "Translation Tips")
                                }
                                divider
                                NavigationLink { PronunciationGuideView() } label: {
                                    settingsRow(icon: "textformat.abc", tint: colors.secondary, background: colors.glassPink, title: "Pronunciation Guide")
                                }
                            }
                        }
                    }

                    section("Help & About") {
                        GlassCard(padding: 0, colors: colors, isDark: true) {
                            VStack(spacing: 0) {
                                NavigationLink { HelpView() } label: {
                                    settingsRow(icon: "questionmark.circle", tint: colors.success, background: colors.glassGreen, title: "Help & Support")
                                }
                                divider
                                NavigationLink { MyMessagesView() } label: {
                                    settingsRow(icon: "tray", tint: colors.primary, background: colors.primary.opacity(0.12), title: "My messages")
                                }
                                divider
                                NavigationLink { AboutView() } label: {
                                    settingsRow(icon: "info.circle", tint: colors.primary, background: colors.glassCyan, title: "About Zomi Translator")
                                }
                                divider
                                NavigationLink { PrivacyView() } label: {
                                    settingsRow(icon: "hand.raised", tint: colors.tertiary, background: colors.glassPurple, title: "Privacy Policy")
                                }
                                divider
                                NavigationLink { TermsView() } label: {
                                    settingsRow(icon: "doc.plaintext", tint: colors.accent, background: colors.glassYellow, title: "Terms of Service")
                                }
                            }
                        }
                    }

                    section("Data") {
                        VStack(alignment: .leading, spacing: 10) {
                            GlassCard(padding: 0, colors: colors, isDark: true) {
                                Button {
                                    showResetConfirm = true
                                } label: {
                                    settingsRow(icon: "trash", tint: ThemeColors.current.error, background: ThemeColors.current.error.opacity(0.18), title: "Clear history", chevron: false)
                                }
                                .buttonStyle(.plain)
                            }
                            Text("Your translation history is saved on this device. When you're signed in, it also syncs with your account.")
                                .font(.footnote)
                                .foregroundStyle(colors.textMuted)
                                .padding(.horizontal, 4)
                        }
                    }

                    VStack(spacing: 4) {
                        Text("Zomi Translator")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(colors.textSecondary)
                        Text(AppInfo.version)
                            .font(.footnote)
                            .foregroundStyle(colors.textMuted)
                        Text("\u{00A9} 2026 Zomi Translator")
                            .font(.footnote)
                            .foregroundStyle(colors.textMuted)
                            .multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 32)
                .frame(maxWidth: sizeClass == .regular ? 720 : .infinity)
                .frame(maxWidth: .infinity)
            }
        }
        .confirmationDialog(L("Clear all history?"), isPresented: $showResetConfirm, titleVisibility: .visible) {
            Button(L("Clear history"), role: .destructive) {
                Haptics.warning()
                translations.clear()
                showResetDone = true
            }
            Button(L("Cancel"), role: .cancel) {}
        } message: {
            Text("This removes every saved translation on this device. It can't be undone.")
        }
        .alert(L("Done"), isPresented: $showResetDone) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Your history on this device has been cleared.")
        }
    }

    private var header: some View {
        HStack(spacing: 14) {
            HeaderIconTile(
                systemImage: "gearshape",
                gradient: [ThemeColors.current.tertiary.opacity(0.4), ThemeColors.current.primary.opacity(0.4)],
                borderColor: colors.glassBorder
            )
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(L("Settings"))
                    .font(.title.bold())
                    .foregroundStyle(colors.text)
                Text(L("Account, help, and privacy"))
                    .font(.subheadline)
                    .foregroundStyle(colors.textSecondary)
            }
            Spacer()
        }
        .padding(.top, 8)
    }

    private var divider: some View {
        Rectangle()
            .fill(colors.glassBorder)
            .frame(height: 1)
            .padding(.leading, 74)
    }

    private func section(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(L(title))
                .font(.title3.bold())
                .foregroundStyle(colors.text)
                .accessibilityAddTraits(.isHeader)
            content()
        }
    }

    private func settingsRow(icon: String, tint: Color, background: Color, title: String, chevron: Bool = true) -> some View {
        HStack(spacing: 14) {
            background
                .frame(width: 44, height: 44)
                .overlay {
                    Image(systemName: icon)
                        .font(.body)
                        .foregroundStyle(tint)
                        .allowsHitTesting(false)
                }
                .clipShape(.rect(cornerRadius: 14))
                .accessibilityHidden(true)

            Text(L(title))
                .font(.body)
                .foregroundStyle(colors.text)
                .multilineTextAlignment(.leading)
            Spacer()
            if chevron {
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(colors.textMuted)
                    .accessibilityHidden(true)
            }
        }
        .padding(16)
        .contentShape(.rect)
    }
}
