//
//  ZomiTranslatorApp.swift
//  ZomiTranslator
//

import SwiftUI

@main
struct ZomiTranslatorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var themeManager = ThemeManager()
    @State private var translationStore = TranslationStore()
    @State private var authManager = AuthManager()
    @State private var historySync = HistorySync()
    @State private var learnStore = LearnStore()
    @State private var collectionsStore = CollectionsStore()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        ScreenshotDemo.prepareDefaults()
        // Build the dictionary search index in the background so the first
        // keystroke on Translate or Dictionary is instant.
        DictionaryData.warmUp()
        AppRouter.registerQuickActions()
        ProblemReporter.shared.start()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(themeManager)
                .environment(translationStore)
                .environment(authManager)
                .environment(AppRouter.shared)
                .environment(NetworkMonitor.shared)
                .environment(historySync)
                .environment(learnStore)
                .environment(collectionsStore)
                // Widgets, Siri and links open Translate or Dictionary.
                .onOpenURL { url in AppRouter.shared.handle(url: url) }
                .task {
                    historySync.attach(store: translationStore, auth: authManager)
                    learnStore.attach(auth: authManager)
                    collectionsStore.attach(auth: authManager)
                    await historySync.syncNow()
                    await learnStore.syncOnSignIn()
                    await collectionsStore.syncOnSignIn()
                }
                // Signing in (or the saved session loading) merges this
                // device's history with the account's.
                .onChange(of: authManager.user?.id) { _, newId in
                    guard newId != nil else {
                        learnStore.signedOut()
                        collectionsStore.signedOut()
                        return
                    }
                    Task {
                        await historySync.syncNow()
                        await learnStore.syncOnSignIn()
                        await collectionsStore.syncOnSignIn()
                    }
                }
                .onChange(of: scenePhase) { _, phase in
                    guard phase == .active else { return }
                    learnStore.refreshDay()
                    guard authManager.isSignedIn else { return }
                    Task {
                        await learnStore.syncOnSignIn()
                        await collectionsStore.syncOnSignIn()
                        await historySync.syncNow()
                    }
                }
        }
    }
}
