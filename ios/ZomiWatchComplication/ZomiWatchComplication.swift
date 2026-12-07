import WidgetKit
import SwiftUI

nonisolated struct WordEntry: TimelineEntry {
    let date: Date
    let word: LearnWord?
}

/// Today's word, then tomorrow's at local midnight.
nonisolated struct WordProvider: TimelineProvider {
    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: .now, word: LearnWord(id: "placeholder", english: "joy", zomi: "lungdamna", pos: "noun", topic: nil))
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        completion(WordEntry(date: .now, word: WordOfDay.word(for: .now)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WordEntry>) -> Void) {
        let now = Date.now
        let midnight = Calendar.current.startOfDay(for: now).addingTimeInterval(86_400)
        let entries = [
            WordEntry(date: now, word: WordOfDay.word(for: now)),
            WordEntry(date: midnight, word: WordOfDay.word(for: midnight)),
        ]
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

private let cyan = Color(red: 0.0, green: 0.941, blue: 1.0)

struct ComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WordEntry

    var body: some View {
        let zomi = entry.word?.zomi ?? "Zomi"
        let english = entry.word?.english ?? ""
        switch family {
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Image(systemName: "text.book.closed.fill")
                        .font(.system(size: 12, weight: .semibold))
                    Text(zomi)
                        .font(.system(size: 17, weight: .semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .foregroundStyle(cyan)
                .widgetAccentable()
                Text(english)
                    .font(.system(size: 15))
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .accessoryInline:
            Label("\(zomi) · \(english)", systemImage: "text.book.closed")
        case .accessoryCorner:
            Image(systemName: "text.book.closed.fill")
                .font(.system(size: 20, weight: .semibold))
                .widgetAccentable()
                .widgetLabel { Text(zomi) }
        default:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: "text.book.closed.fill")
                        .font(.system(size: 11, weight: .semibold))
                        .widgetAccentable()
                    Text(zomi)
                        .font(.system(size: 12, weight: .semibold))
                        .lineLimit(2)
                        .minimumScaleFactor(0.5)
                        .multilineTextAlignment(.center)
                }
                .padding(4)
            }
        }
    }
}

struct ZomiWatchComplication: Widget {
    let kind: String = "ZomiWatchComplication"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: WordProvider()) { entry in
            ComplicationView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Zomi word of the day")
        .description("Today's Zomi word and its meaning.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}
