import SwiftUI

@main
struct ZomiWatchApp: App {
    var body: some Scene {
        WindowGroup {
            HomeView()
                .task { await DictionaryData.prepare() }
        }
    }
}
