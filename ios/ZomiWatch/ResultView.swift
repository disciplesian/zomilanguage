import SwiftUI

@Observable
final class LookupModel {
    enum Phase {
        case loading
        case done(text: String, source: ResultSource, alternatives: [String], verifiedWords: Int?, totalWords: Int?)
        case failed(String)
    }

    let lookup: Lookup
    var phase: Phase = .loading
    var related: [DictionaryEntry] = []
    var dictionaryLoading = !DictionaryData.isReady

    init(lookup: Lookup) {
        self.lookup = lookup
    }

    func run() async {
        phase = .loading
        await DictionaryData.prepare()
        dictionaryLoading = false
        let text = lookup.text
        let direction = lookup.zomiToEnglish
        let local = await Task.detached(priority: .userInitiated) { () -> (instant: (text: String, alternatives: [String])?, matches: [DictionaryEntry]) in
            let instant = DictionaryData.instantTranslation(text, zomiToEnglish: direction)
            let short = text.split(separator: " ").count <= 3
            let matches = short ? DictionaryData.search(text, limit: 6) : []
            return (instant, matches)
        }.value

        if let instant = local.instant {
            let shown = Set(([instant.text] + instant.alternatives).map { $0.lowercased() })
            related = local.matches.filter {
                !shown.contains((direction ? $0.english : $0.zomi).lowercased())
            }.prefix(4).map { $0 }
            phase = .done(text: instant.text, source: .verified, alternatives: instant.alternatives, verifiedWords: nil, totalWords: nil)
            RecentLookups.add(lookup)
            WatchHaptics.success()
            return
        }

        do {
            let result = try await WatchTranslator.translate(text, zomiToEnglish: direction)
            related = []
            phase = .done(text: result.text, source: result.source, alternatives: [], verifiedWords: result.verifiedWords, totalWords: result.totalWords)
            RecentLookups.add(lookup)
            WatchHaptics.success()
        } catch {
            related = Array(local.matches.prefix(4))
            phase = .failed(WatchTranslator.message(for: error))
            WatchHaptics.failure()
        }
    }
}

struct ResultView: View {
    @State private var model: LookupModel

    init(lookup: Lookup) {
        _model = State(initialValue: LookupModel(lookup: lookup))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Text(model.lookup.text)
                    .font(.system(size: 15))
                    .foregroundStyle(WatchPalette.secondary)
                    .lineLimit(4)

                content

                if !model.related.isEmpty {
                    relatedList
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .navigationTitle(model.lookup.zomiToEnglish ? "ZO → EN" : "EN → ZO")
        .containerBackground(for: .navigation) { WatchPalette.sky }
        .task { await model.run() }
    }

    @ViewBuilder
    private var content: some View {
        switch model.phase {
        case .loading:
            HStack(spacing: 8) {
                ProgressView()
                    .frame(width: 20, height: 20)
                Text(model.dictionaryLoading ? L("Loading the dictionary…") : L("Translating…"))
                    .font(.system(size: 13))
                    .foregroundStyle(WatchPalette.secondary)
            }
            .padding(.vertical, 6)

        case let .done(text, source, alternatives, verifiedWords, totalWords):
            VStack(alignment: .leading, spacing: 6) {
                SourceBadge(source: source)
                Text(text)
                    .font(.system(size: 20, weight: .medium))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                if !alternatives.isEmpty {
                    Text(alternatives.joined(separator: " · "))
                        .font(.system(size: 13))
                        .foregroundStyle(WatchPalette.secondary)
                }
                if source == .ai, let verifiedWords, let totalWords, totalWords > 0 {
                    Text(String(format: L("Verified words: %d of %d"), verifiedWords, totalWords))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(WatchPalette.mint)
                }
                let english = model.lookup.zomiToEnglish ? text : model.lookup.text
                Button {
                    WatchHaptics.tap()
                    WatchSpeaker.speakEnglish(english)
                } label: {
                    Label(L("Hear English"), systemImage: "speaker.wave.2.fill")
                        .font(.system(size: 15, weight: .semibold))
                }
                .buttonStyle(.bordered)
                .tint(WatchPalette.cyan)
                .padding(.top, 4)
            }

        case let .failed(message):
            VStack(alignment: .leading, spacing: 6) {
                Text(message)
                    .font(.system(size: 13))
                    .foregroundStyle(WatchPalette.amber)
                    .fixedSize(horizontal: false, vertical: true)
                Button(L("Try again")) {
                    WatchHaptics.tap()
                    Task { await model.run() }
                }
                .buttonStyle(.bordered)
                .tint(WatchPalette.cyan)
            }
        }
    }

    private var relatedList: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(isFailed ? L("Did you mean") : L("Also in the dictionary"))
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(WatchPalette.secondary)
                .padding(.top, 6)
            ForEach(model.related) { entry in
                VStack(alignment: .leading, spacing: 2) {
                    Text(model.lookup.zomiToEnglish ? entry.zomi : entry.english)
                        .font(.system(size: 15, weight: .medium))
                        .lineLimit(2)
                    Text(model.lookup.zomiToEnglish ? entry.english : entry.zomi)
                        .font(.system(size: 13))
                        .foregroundStyle(WatchPalette.mint)
                        .lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(8)
                .background(WatchPalette.card, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .accessibilityElement(children: .combine)
            }
        }
    }

    private var isFailed: Bool {
        if case .failed = model.phase { return true }
        return false
    }
}
