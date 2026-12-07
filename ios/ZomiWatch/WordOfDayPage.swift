import SwiftUI

/// Today's word, the same one the iPhone app, widget and website show.
struct WordOfDayPage: View {
    let onLookUp: (String) -> Void

    var body: some View {
        TimelineView(.everyMinute) { context in
            let word = WordOfDay.word(for: context.date)
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    Label(L("Word of the day"), systemImage: "sparkles")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(WatchPalette.amber)

                    if let word {
                        Button {
                            onLookUp(word.zomi)
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(word.zomi)
                                    .font(.system(size: 22, weight: .semibold))
                                    .foregroundStyle(WatchPalette.cyan)
                                    .lineLimit(2)
                                    .minimumScaleFactor(0.7)
                                Text(word.english)
                                    .font(.system(size: 17))
                                    .foregroundStyle(.white)
                                    .lineLimit(3)
                                let meta = [word.pos, word.topic].compactMap { $0 }.filter { !$0.isEmpty }
                                if !meta.isEmpty {
                                    Text(meta.joined(separator: " · "))
                                        .font(.system(size: 12))
                                        .foregroundStyle(WatchPalette.secondary)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint(L("Look up"))

                        Button {
                            WatchHaptics.tap()
                            WatchSpeaker.speakEnglish(word.english)
                        } label: {
                            Label(L("Hear English"), systemImage: "speaker.wave.2.fill")
                                .font(.system(size: 15, weight: .semibold))
                        }
                        .buttonStyle(.bordered)
                        .tint(WatchPalette.cyan)
                    } else {
                        Text(L("That didn't work. Please try again."))
                            .font(.system(size: 13))
                            .foregroundStyle(WatchPalette.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}
