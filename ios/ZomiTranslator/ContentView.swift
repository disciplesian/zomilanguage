import SwiftUI

/// Root navigation: Translate · Dictionary · Learn · History · Settings.
/// Bottom tabs on iPhone; a sidebar on iPad and wide windows.
struct ContentView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(AppRouter.self) private var router
    @AppStorage("whats_new_seen_v12") private var whatsNewSeen = false
    @State private var showWhatsNew = false
    @AppStorage(UiLanguage.storageKey) private var uiLanguage: String = UiLanguage.english.rawValue
    @AppStorage("ai_consent_given") private var welcomeDone = false
    @Environment(\.colorScheme) private var systemScheme
    @State private var showSplash = !ScreenshotDemo.isActive

    var body: some View {
        ZStack {
            tabs
                .id("\(uiLanguage)-\(theme.theme.rawValue)-\(theme.colors.isDark)")

            if theme.decorations.showsTreeAndSnow && !showSplash {
                SnowfallView(flakeCount: 26)
                    .allowsHitTesting(false)
                    .ignoresSafeArea()
                    .transition(.opacity)
            }

            if theme.isMoonlit && !showSplash {
                MoonlightView()
                    .transition(.opacity)
                    .zIndex(1)
            }

            if showSplash {
                SplashView {
                    withAnimation(.easeOut(duration: 0.3)) { showSplash = false }
                }
                .transition(.opacity)
                .zIndex(2)
            }
        }
        .tint(theme.colors.primary)
        .preferredColorScheme(theme.preferredColorScheme)
        .onAppear {
            theme.systemIsDark = systemScheme == .dark
            applyTabBarAppearance()
        }
        .onChange(of: systemScheme) { _, scheme in
            theme.systemIsDark = scheme == .dark
            applyTabBarAppearance()
        }
        .onChange(of: theme.theme) { _, _ in applyTabBarAppearance() }
        .fullScreenCover(isPresented: Binding(
            get: { !welcomeDone && !showSplash && !ScreenshotDemo.isActive },
            set: { _ in }
        )) {
            WelcomeView {
                UserDefaults.standard.set(true, forKey: "dictionary_ai_consent_given")
                welcomeDone = true
            }
            .preferredColorScheme(theme.preferredColorScheme)
        }
    }

    private var tabs: some View {
        @Bindable var router = router
        return TabView(selection: $router.selectedTab) {
            Tab(L("Translate"), systemImage: "translate", value: AppTab.translate) {
                NavigationStack {
                    TranslatorView()
                        .toolbar(.hidden, for: .navigationBar)
                        .holidayGarland()
                        .screenshotScreen("translate", scenario: ScreenshotDemo.scenario)
                }
            }

            Tab(L("Dictionary"), systemImage: "book.fill", value: AppTab.dictionary) {
                NavigationStack {
                    DictionaryView()
                        .navigationTitle(L("Dictionary"))
                        .navigationBarTitleDisplayMode(.inline)
                        .brandLogoToolbar()
                        .holidayGarland()
                        .screenshotScreen("dictionary", scenario: ScreenshotDemo.scenario)
                }
            }

            Tab(L("Learn"), systemImage: "graduationcap", value: AppTab.learn) {
                // Learn owns its NavigationStack (flashcards, quiz, phrasebook, lists).
                LearnView()
                    .holidayGarland()
                    .screenshotScreen("learn", scenario: ScreenshotDemo.scenario)
            }

            Tab(L("History"), systemImage: "clock.arrow.circlepath", value: AppTab.history) {
                NavigationStack {
                    HistoryView()
                        .brandLogoToolbar()
                        .holidayGarland()
                        .screenshotScreen("history", scenario: ScreenshotDemo.scenario)
                }
            }

            Tab(L("Settings"), systemImage: "gearshape", value: AppTab.settings) {
                NavigationStack {
                    SettingsView()
                        .navigationTitle(L("Settings"))
                        .navigationBarTitleDisplayMode(.inline)
                        .brandLogoToolbar()
                        .holidayGarland()
                        .screenshotScreen("settings", scenario: ScreenshotDemo.scenario)
                }
            }
        }
        .tabViewStyle(.sidebarAdaptable)
        .onChange(of: router.selectedTab) { _, _ in
            // Switching tabs always closes the keyboard.
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        }
        .onAppear {
            if !whatsNewSeen && UserDefaults.standard.object(forKey: "ai_consent_given") != nil {
                showWhatsNew = true
            }
            whatsNewSeen = true
        }
        .sheet(isPresented: $showWhatsNew) {
            WhatsNewView()
                .presentationDetents([.medium, .large])
        }
    }

    /// Tab bar in the theme's surface colour with a hairline top border.
    private func applyTabBarAppearance() {
        let appearance = UITabBarAppearance()
        appearance.configureWithTransparentBackground()
        appearance.backgroundColor = theme.colors.tabBarUI
        appearance.shadowColor = theme.colors.hairlineUI
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
    }
}

/// One-time note shown after updating to this version.
struct WhatsNewView: View {
    @Environment(\.dismiss) private var dismiss
    private var colors: ThemeColors { ThemeColors.current }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: colors.isDark)
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("What's new")
                        .font(.largeTitle.bold())
                        .foregroundStyle(colors.text)
                    row("gift", "Free for everyone", "Translate Zomi and English without signing in.")
                    row("bolt.fill", "Instant words", "Dictionary words appear the moment you type, even offline.")
                    row("hare.fill", "Faster sentences", "Sentences start appearing in about a second.")
                    row("sparkles", "Lighter app", "A simpler app focused on Translate, Dictionary, and History.")
                    Button {
                        dismiss()
                    } label: {
                        Text("Continue")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .foregroundStyle(ThemeColors.current.onPrimary)
                            .background(colors.primary)
                            .clipShape(.rect(cornerRadius: 14))
                    }
                    .padding(.top, 6)
                }
                .padding(24)
                .frame(maxWidth: 560)
                .frame(maxWidth: .infinity)
            }
        }
    }

    private func row(_ icon: String, _ title: String, _ body: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(colors.primary)
                .frame(width: 32)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline).foregroundStyle(colors.text)
                Text(body).font(.subheadline).foregroundStyle(colors.textSecondary)
            }
        }
    }
}

#Preview {
    ContentView()
        .environment(ThemeManager())
        .environment(TranslationStore())
        .environment(AuthManager())
        .environment(AppRouter.shared)
        .environment(NetworkMonitor.shared)
        .environment(LearnStore())
        .environment(CollectionsStore())
}
