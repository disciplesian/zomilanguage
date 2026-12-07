import WidgetKit
import SwiftUI

// MARK: - Palette (night sky, matches the app)

private enum Palette {
    static let skyTop = Color(red: 0.043, green: 0.063, blue: 0.125)      // #0B1020
    static let skyBottom = Color(red: 0.075, green: 0.110, blue: 0.220)   // #131C38
    static let cyan = Color(red: 0.0, green: 0.941, blue: 1.0)            // #00F0FF
    static let mint = Color(red: 0.302, green: 0.910, blue: 0.761)        // #4DE8C2
    static let text = Color.white
    static let secondary = Color.white.opacity(0.68)
}

private struct NightSky: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Palette.skyTop, Palette.skyBottom], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [Palette.cyan.opacity(0.22), .clear], center: .topTrailing, startRadius: 0, endRadius: 160)
        }
    }
}

private func lookupURL(_ word: LearnWord?) -> URL {
    guard let word,
          let q = word.zomi.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
          let url = URL(string: "zomitranslator://dictionary?q=\(q)") else {
        return URL(string: "zomitranslator://dictionary")!
    }
    return url
}

// MARK: - Word of the day

nonisolated struct WordEntry: TimelineEntry {
    let date: Date
    let word: LearnWord?
}

nonisolated struct WordProvider: TimelineProvider {
    private static let sample = LearnWord(id: "sample", english: "joy, happiness", zomi: "lungdamna", pos: "noun", topic: "feelings")

    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: .now, word: Self.sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        completion(WordEntry(date: .now, word: WordOfDay.word() ?? Self.sample))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WordEntry>) -> Void) {
        // Today's word now, tomorrow's at midnight; then ask again.
        let now = Date.now
        let calendar = Calendar.current
        let midnight = calendar.startOfDay(for: calendar.date(byAdding: .day, value: 1, to: now) ?? now)
        let entries = [
            WordEntry(date: now, word: WordOfDay.word(for: now)),
            WordEntry(date: midnight, word: WordOfDay.word(for: midnight)),
        ]
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

struct WordOfDayView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WordEntry

    var body: some View {
        switch family {
        case .accessoryInline:
            Text("\(entry.word?.zomi ?? "Zomi") · \(entry.word?.english ?? "")")
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Word of the day")
                    .font(.caption2)
                    .widgetAccentable()
                Text(entry.word?.zomi ?? "—")
                    .font(.headline)
                    .lineLimit(1)
                Text(entry.word?.english ?? "")
                    .font(.caption)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium:
            medium
        default:
            small
        }
    }

    private var label: some View {
        HStack(spacing: 5) {
            Image(systemName: "sparkles")
            Text("Word of the day")
        }
        .font(.caption.weight(.medium))
        .foregroundStyle(Palette.cyan)
    }

    private var verified: some View {
        HStack(spacing: 4) {
            Image(systemName: "checkmark.seal.fill")
            Text("Verified")
        }
        .font(.caption.weight(.medium))
        .foregroundStyle(Palette.mint)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            label
            Spacer(minLength: 0)
            Text(entry.word?.zomi ?? "—")
                .font(.title3.weight(.semibold))
                .foregroundStyle(Palette.text)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
            Text(entry.word?.english ?? "")
                .font(.footnote)
                .foregroundStyle(Palette.secondary)
                .lineLimit(2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var medium: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                label
                Spacer(minLength: 0)
                Text(entry.word?.zomi ?? "—")
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(Palette.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text(entry.word?.english ?? "")
                    .font(.subheadline)
                    .foregroundStyle(Palette.secondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 6) {
                verified
                if let pos = entry.word?.pos, !pos.isEmpty {
                    Text(pos)
                        .font(.caption)
                        .foregroundStyle(Palette.secondary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Color.white.opacity(0.08), in: Capsule())
                }
                Spacer(minLength: 0)
                Image(systemName: "book.fill")
                    .font(.title3)
                    .foregroundStyle(Palette.cyan.opacity(0.8))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct ZomiWidget: Widget {
    let kind = "ZomiWordOfDay"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: WordProvider()) { entry in
            WordOfDayView(entry: entry)
                .widgetURL(lookupURL(entry.word))
                .containerBackground(for: .widget) { NightSky() }
        }
        .configurationDisplayName("Word of the day")
        .description("A new Zomi word every day.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

// MARK: - Quick translate

nonisolated struct StaticEntry: TimelineEntry {
    let date: Date
}

nonisolated struct StaticProvider: TimelineProvider {
    func placeholder(in context: Context) -> StaticEntry { StaticEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (StaticEntry) -> Void) { completion(StaticEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StaticEntry>) -> Void) {
        completion(Timeline(entries: [StaticEntry(date: .now)], policy: .never))
    }
}

struct QuickTranslateView: View {
    @Environment(\.widgetFamily) private var family

    var body: some View {
        if family == .systemSmall {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: "character.bubble.fill")
                    .font(.title2)
                    .foregroundStyle(Palette.cyan)
                Spacer(minLength: 0)
                Text("Translate")
                    .font(.headline)
                    .foregroundStyle(Palette.text)
                Text("Zomi ⇄ English")
                    .font(.caption)
                    .foregroundStyle(Palette.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .widgetURL(URL(string: "zomitranslator://translate"))
        } else {
            VStack(alignment: .leading, spacing: 10) {
                Link(destination: URL(string: "zomitranslator://translate")!) {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .foregroundStyle(Palette.secondary)
                        Text("Type in Zomi or English…")
                            .font(.subheadline)
                            .foregroundStyle(Palette.secondary)
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 12)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(Color.white.opacity(0.08), in: .rect(cornerRadius: 12))
                    .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.cyan.opacity(0.35), lineWidth: 1) }
                }
                HStack(spacing: 8) {
                    tile("Translate", systemImage: "character.bubble.fill", url: "zomitranslator://translate")
                    tile("Dictionary", systemImage: "book.fill", url: "zomitranslator://dictionary")
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private func tile(_ title: String, systemImage: String, url: String) -> some View {
        Link(destination: URL(string: url)!) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                    .foregroundStyle(Palette.cyan)
                Text(title)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.text)
            }
            .frame(maxWidth: .infinity, minHeight: 40)
            .background(Color.white.opacity(0.06), in: .rect(cornerRadius: 12))
        }
    }
}

struct QuickTranslateWidget: Widget {
    let kind = "ZomiQuickTranslate"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: StaticProvider()) { _ in
            QuickTranslateView()
                .containerBackground(for: .widget) { NightSky() }
        }
        .configurationDisplayName("Quick translate")
        .description("Open the translator or dictionary in one tap.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

#Preview(as: .systemMedium) {
    ZomiWidget()
} timeline: {
    WordEntry(date: .now, word: LearnWord(id: "p", english: "joy, happiness", zomi: "lungdamna", pos: "noun", topic: "feelings"))
}
