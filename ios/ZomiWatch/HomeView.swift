import SwiftUI

/// Two vertical pages: quick lookup, then the word of the day.
struct HomeView: View {
    @AppStorage(UiLanguage.storageKey) private var uiLanguage = UiLanguage.english.rawValue
    @AppStorage("watch_zomi_to_english") private var zomiToEnglish = true
    @State private var path: [Lookup] = []
    @State private var query = ""
    @State private var recent: [Lookup] = RecentLookups.load()

    var body: some View {
        NavigationStack(path: $path) {
            TabView {
                lookupPage
                WordOfDayPage { word in
                    open(Lookup(text: word, zomiToEnglish: true))
                }
            }
            .tabViewStyle(.verticalPage)
            .containerBackground(for: .tabView) { WatchPalette.sky }
            .navigationDestination(for: Lookup.self) { lookup in
                ResultView(lookup: lookup)
            }
        }
        .tint(WatchPalette.cyan)
        .id(uiLanguage)
        .onChange(of: path) { _, newValue in
            if newValue.isEmpty { recent = RecentLookups.load() }
        }
    }

    private var lookupPage: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 4) {
                    Text("Zomi")
                        .foregroundStyle(WatchPalette.cyan)
                    Text(L("Translator"))
                        .foregroundStyle(.white)
                }
                .font(.system(size: 17, weight: .semibold))

                Button {
                    WatchHaptics.tap()
                    zomiToEnglish.toggle()
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "arrow.left.arrow.right")
                            .font(.system(size: 12, weight: .semibold))
                        Text(zomiToEnglish ? L("Zomi → English") : L("English → Zomi"))
                            .font(.system(size: 13, weight: .medium))
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, minHeight: 32)
                }
                .buttonStyle(.bordered)
                .buttonBorderShape(.capsule)
                .tint(WatchPalette.cyan)
                .accessibilityHint(L("Swap direction"))

                TextField(L("Type, speak or scribble"), text: $query)
                    .textContentType(.none)
                    .submitLabel(.search)
                    .onSubmit(submit)

                if !recent.isEmpty {
                    Text(L("Recent"))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(WatchPalette.secondary)
                        .padding(.top, 4)
                    ForEach(recent, id: \.self) { item in
                        Button {
                            open(item)
                        } label: {
                            HStack {
                                Text(item.text)
                                    .font(.system(size: 15))
                                    .lineLimit(1)
                                Spacer(minLength: 4)
                                Text(item.zomiToEnglish ? "ZO" : "EN")
                                    .font(.system(size: 12, weight: .medium))
                                    .foregroundStyle(WatchPalette.secondary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .buttonStyle(.bordered)
                    }
                    Button(L("Clear recent"), role: .destructive) {
                        WatchHaptics.tap()
                        RecentLookups.clear()
                        recent = []
                    }
                    .font(.system(size: 13))
                    .buttonStyle(.plain)
                    .foregroundStyle(WatchPalette.secondary)
                }

                Button {
                    WatchHaptics.tap()
                    uiLanguage = uiLanguage == UiLanguage.zomi.rawValue ? UiLanguage.english.rawValue : UiLanguage.zomi.rawValue
                } label: {
                    HStack {
                        Image(systemName: "globe")
                        VStack(alignment: .leading, spacing: 1) {
                            Text(L("Interface language"))
                                .font(.system(size: 12))
                                .foregroundStyle(WatchPalette.secondary)
                            Text(uiLanguage == UiLanguage.zomi.rawValue ? "Zomi" : "English")
                                .font(.system(size: 15, weight: .medium))
                        }
                        Spacer(minLength: 0)
                    }
                }
                .buttonStyle(.bordered)
                .padding(.top, 6)
            }
            .padding(.horizontal, 2)
        }
    }

    private func submit() {
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        query = ""
        open(Lookup(text: text, zomiToEnglish: zomiToEnglish))
    }

    private func open(_ lookup: Lookup) {
        WatchHaptics.tap()
        path.append(lookup)
    }
}
