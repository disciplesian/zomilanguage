import SwiftUI

/// Where the Learn tab can go. One stack for the whole tab.
enum LearnRoute: Hashable {
    case flashcards(FlashDeck)
    case quiz(topic: String?)
    case phrasebook
    case phraseTopic(String)
    case collections
    case collection(String)
}

enum FlashDeck: Hashable {
    case review
    case topic(String)
}

/// Learn: word of the day, streak, flashcards, quiz, phrasebook and word lists.
struct LearnView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(LearnStore.self) private var learn
    @Environment(CollectionsStore.self) private var collections
    @State private var path: [LearnRoute] = []
    @State private var saveItem: CollectionsStore.NewItem?

    private var colors: ThemeColors { theme.colors }
    private let word = WordOfDay.word()

    var body: some View {
        NavigationStack(path: $path) {
            ZStack {
                AppBackground(colors: colors, isDark: true, showOrbs: true)
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        header
                        if let word { wordOfDay(word) }
                        streakCard
                        grid
                        phraseTopics
                        learnTopics
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 8)
                    .padding(.bottom, 32)
                    .frame(maxWidth: 640)
                    .frame(maxWidth: .infinity)
                }
                .scrollIndicators(.hidden)
            }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: LearnRoute.self) { route in
                destination(route)
            }
        }
        .onAppear { learn.refreshDay() }
        .sheet(item: $saveItem) { item in
            SaveToCollectionSheet(item: item)
        }
    }

    @ViewBuilder
    private func destination(_ route: LearnRoute) -> some View {
        switch route {
        case .flashcards(let deck): FlashcardsView(deck: deck)
        case .quiz(let topic): QuizView(topic: topic)
        case .phrasebook: PhrasebookView()
        case .phraseTopic(let id): PhraseTopicView(topicId: id)
        case .collections: CollectionsView()
        case .collection(let id): CollectionDetailView(listId: id)
        }
    }

    // MARK: Sections

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L("Learn"))
                .scaledFont(size: 22, weight: .semibold)
                .foregroundStyle(colors.text)
                .accessibilityAddTraits(.isHeader)
            Text(L("A few minutes a day builds your Zomi."))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
        }
        .padding(.top, 8)
    }

    private func wordOfDay(_ word: LearnWord) -> some View {
        GlassCard(variant: .cyan, glow: true, colors: colors) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(L("Word of the day"))
                        .scaledFont(size: 13, weight: .medium)
                        .foregroundStyle(colors.primary)
                        .textCase(.uppercase)
                    Spacer()
                    SourceBadge(source: .verified)
                }
                Text(word.zomi)
                    .scaledFont(size: 28, weight: .semibold)
                    .foregroundStyle(colors.text)
                    .textSelection(.enabled)
                HStack(spacing: 6) {
                    Text(word.english)
                        .scaledFont(size: 17)
                        .foregroundStyle(colors.textSecondary)
                    if let pos = word.pos, !pos.isEmpty {
                        Text(pos)
                            .scaledFont(size: 12, weight: .medium)
                            .foregroundStyle(colors.textMuted)
                    }
                }
                Divider().overlay(colors.glassBorder)
                HStack(spacing: 10) {
                    LearnChipButton(title: L("Hear English"), symbol: "speaker.wave.2.fill", colors: colors) {
                        Haptics.light()
                        Speaker.speakEnglish(word.english)
                    }
                    LearnChipButton(title: L("Save"), symbol: "bookmark.fill", colors: colors) {
                        Haptics.light()
                        saveItem = .init(front: word.zomi, back: word.english, from: "zomi", to: "english", source: .verified)
                    }
                }
            }
        }
    }

    private var streakCard: some View {
        GlassCard(colors: colors) {
            HStack(spacing: 14) {
                ZStack {
                    Circle().stroke(colors.glassBorder, lineWidth: 5)
                    Circle()
                        .trim(from: 0, to: min(1, Double(learn.todayXp) / Double(LearnRules.dailyGoalXp)))
                        .stroke(colors.accent, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .animation(.easeOut(duration: 0.5), value: learn.todayXp)
                    Image(systemName: "flame.fill")
                        .font(.system(size: 18))
                        .foregroundStyle(learn.streak > 0 ? colors.secondary : colors.textMuted)
                }
                .frame(width: 50, height: 50)
                .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 3) {
                    Text(String(format: L("%d-day streak"), learn.streak))
                        .scaledFont(size: 17, weight: .semibold)
                        .foregroundStyle(colors.text)
                    Text(String(format: L("%d of %d points today"), min(learn.todayXp, 999), LearnRules.dailyGoalXp))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                }
                Spacer(minLength: 8)
                HStack(spacing: 6) {
                    ForEach(Array(learn.week.enumerated()), id: \.offset) { _, day in
                        VStack(spacing: 4) {
                            Text(day.date.formatted(.dateTime.weekday(.narrow)))
                                .scaledFont(size: 12, weight: .medium)
                                .foregroundStyle(colors.textMuted)
                            Circle()
                                .fill(day.done ? colors.accent : .clear)
                                .overlay(Circle().stroke(day.done ? colors.accent : colors.textMuted, lineWidth: 1.5))
                                .frame(width: 12, height: 12)
                        }
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(String(format: L("Practised %d of the last 7 days"), learn.week.filter(\.done).count))
            }
        }
    }

    private var grid: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            LearnTile(title: L("Flashcards"), detail: String(format: L("%d due"), learn.dueCount), symbol: "rectangle.on.rectangle.angled", tint: colors.primary, colors: colors) {
                path.append(.flashcards(.review))
            }
            LearnTile(title: L("Quiz"), detail: L("10 questions"), symbol: "questionmark.circle.fill", tint: colors.accent, colors: colors) {
                path.append(.quiz(topic: nil))
            }
            LearnTile(title: L("Phrasebook"), detail: String(format: L("%d topics"), Phrasebook.topics.count), symbol: "book.pages.fill", tint: colors.secondary, colors: colors) {
                path.append(.phrasebook)
            }
            LearnTile(title: L("My word lists"), detail: "\(collections.lists.count)", symbol: "list.bullet.rectangle.fill", tint: colors.success, colors: colors) {
                path.append(.collections)
            }
        }
    }

    private var phraseTopics: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L("Phrasebook topics"))
                .scaledFont(size: 17, weight: .semibold)
                .foregroundStyle(colors.text)
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(Phrasebook.topics) { topic in
                        Button {
                            Haptics.selection()
                            path.append(.phraseTopic(topic.id))
                        } label: {
                            Label(L(topic.name), systemImage: topic.symbol)
                                .scaledFont(size: 15, weight: .medium)
                                .foregroundStyle(colors.text)
                                .padding(.horizontal, 14)
                                .frame(minHeight: 44)
                                .background(Color(hexString: topic.color).opacity(0.16), in: .capsule)
                                .overlay(Capsule().stroke(Color(hexString: topic.color).opacity(0.5), lineWidth: 1))
                        }
                        .buttonStyle(PressableButtonStyle())
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
    }

    private var learnTopics: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L("Practise by topic"))
                .scaledFont(size: 17, weight: .semibold)
                .foregroundStyle(colors.text)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 10)], spacing: 10) {
                ForEach(LearnLibrary.topics) { topic in
                    let words = LearnLibrary.words(topic: topic.id)
                    let learned = words.filter { (learn.progress.cards[$0.id]?.box ?? 0) >= 2 }.count
                    Button {
                        Haptics.selection()
                        path.append(.flashcards(.topic(topic.id)))
                    } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(L(topic.label))
                                .scaledFont(size: 15, weight: .semibold)
                                .foregroundStyle(colors.text)
                                .lineLimit(1)
                            ProgressView(value: words.isEmpty ? 0 : Double(learned) / Double(words.count))
                                .tint(Color(hexString: topic.color))
                            Text(String(format: L("%d of %d learned"), learned, words.count))
                                .scaledFont(size: 12)
                                .foregroundStyle(colors.textMuted)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(colors.glass, in: .rect(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(colors.glassBorder, lineWidth: 1))
                    }
                    .buttonStyle(PressableButtonStyle())
                }
            }
        }
    }
}

extension CollectionsStore.NewItem: Identifiable {
    var id: String { "\(from):\(front)" }
}

// MARK: Shared pieces

struct LearnTile: View {
    let title: String
    let detail: String
    let symbol: String
    let tint: Color
    let colors: ThemeColors
    let action: () -> Void

    var body: some View {
        Button {
            Haptics.light()
            action()
        } label: {
            HStack(spacing: 12) {
                Image(systemName: symbol)
                    .font(.system(size: 20, weight: .medium))
                    .foregroundStyle(Color(hex: 0x0B1020))
                    .frame(width: 44, height: 44)
                    .background(tint, in: .rect(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .scaledFont(size: 15, weight: .semibold)
                        .foregroundStyle(colors.text)
                        .lineLimit(2)
                        .minimumScaleFactor(0.85)
                    Text(detail)
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
            .background(colors.glass, in: .rect(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(colors.glassBorder, lineWidth: 1))
        }
        .buttonStyle(PressableButtonStyle())
    }
}

struct LearnChipButton: View {
    let title: String
    let symbol: String
    let colors: ThemeColors
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: symbol)
                .scaledFont(size: 13, weight: .medium)
                .foregroundStyle(colors.text)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(colors.glass, in: .capsule)
                .overlay(Capsule().stroke(colors.glassBorder, lineWidth: 1))
        }
        .buttonStyle(PressableButtonStyle())
    }
}

/// Full-width primary action, 16 semibold, 50pt tall.
struct LearnPrimaryButton: View {
    let title: String
    var symbol: String? = nil
    let tint: Color
    let action: () -> Void

    var body: some View {
        Button {
            Haptics.medium()
            action()
        } label: {
            HStack(spacing: 8) {
                if let symbol { Image(systemName: symbol) }
                Text(title)
            }
            .scaledFont(size: 16, weight: .semibold)
            .foregroundStyle(Color(hex: 0x0B1020))
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(tint, in: .rect(cornerRadius: 14))
        }
        .buttonStyle(PressableButtonStyle())
    }
}
