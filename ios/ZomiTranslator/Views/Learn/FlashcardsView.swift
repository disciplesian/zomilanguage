import SwiftUI

/// One card: Zomi on the front, English on the back.
struct StudyCard: Identifiable, Hashable {
    let id: String
    let front: String
    let back: String
    var note: String?
    /// Learn word id (`w:<english>`); nil for word-list practice, which isn't scored.
    var learnId: String?
}

/// Spaced-repetition flashcards for the review deck or one topic.
struct FlashcardsView: View {
    let deck: FlashDeck

    @Environment(LearnStore.self) private var learn
    @State private var cards: [StudyCard] = []
    @State private var built = false

    var body: some View {
        CardDeckView(
            title: title,
            cards: cards,
            tint: tint,
            onAnswer: { card, correct in
                if let id = card.learnId { learn.recordReview(wordId: id, correct: correct) }
            },
            restart: build
        )
        .onAppear { if !built { build() } }
    }

    private var title: String {
        switch deck {
        case .review: L("Flashcards")
        case .topic(let id): L(LearnLibrary.topic(id)?.label ?? "Flashcards")
        }
    }

    private var tint: Color {
        switch deck {
        case .review: ThemeColors.current.primary
        case .topic(let id): Color(hexString: LearnLibrary.topic(id)?.color ?? "#00F0FF")
        }
    }

    private func build() {
        built = true
        let now = LearnRules.nowMs()
        let words: [LearnWord]
        switch deck {
        case .review:
            words = LearnLibrary.cardSession(words: LearnLibrary.pool, cards: learn.progress.cards, now: now, newLimit: LearnRules.newCardsPerDay)
        case .topic(let id):
            let topicWords = LearnLibrary.words(topic: id)
            let session = LearnLibrary.cardSession(words: topicWords, cards: learn.progress.cards, now: now, newLimit: 15)
            // Everything in the topic is learned and nothing is due: practise a few anyway.
            words = session.isEmpty ? Array(topicWords.shuffled().prefix(10)) : session
        }
        cards = words.map { StudyCard(id: $0.id, front: $0.zomi, back: $0.english, note: $0.pos, learnId: $0.id) }
    }
}

/// The flip-card practice screen, shared by Learn decks and word lists.
struct CardDeckView: View {
    let title: String
    let cards: [StudyCard]
    let tint: Color
    let onAnswer: (StudyCard, Bool) -> Void
    let restart: () -> Void

    @Environment(ThemeManager.self) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dismiss) private var dismiss
    @State private var index = 0
    @State private var flipped = false
    @State private var knew = 0
    @State private var again = 0

    private var colors: ThemeColors { theme.colors }
    private var done: Bool { index >= cards.count }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
            VStack(spacing: 18) {
                if cards.isEmpty {
                    emptyState
                } else if done {
                    endScreen
                } else {
                    progressBar
                    Spacer(minLength: 0)
                    card(cards[index])
                    Spacer(minLength: 0)
                    controls
                }
            }
            .padding(20)
            .frame(maxWidth: 560)
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: cards) { _, _ in reset() }
    }

    private func reset() {
        index = 0
        flipped = false
        knew = 0
        again = 0
    }

    private var progressBar: some View {
        VStack(spacing: 6) {
            ProgressView(value: Double(index), total: Double(max(cards.count, 1)))
                .tint(tint)
            Text(String(format: L("Card %d of %d"), index + 1, cards.count))
                .scaledFont(size: 13, weight: .medium)
                .foregroundStyle(colors.textSecondary)
        }
    }

    private func card(_ card: StudyCard) -> some View {
        Button {
            Haptics.light()
            if reduceMotion { flipped.toggle() } else {
                withAnimation(.spring(response: 0.45, dampingFraction: 0.8)) { flipped.toggle() }
            }
        } label: {
            ZStack {
                face(text: card.front, caption: L("Zomi"), hint: L("Tap to see the meaning"), note: nil)
                    .opacity(flipped ? 0 : 1)
                face(text: card.back, caption: L("English"), hint: nil, note: card.note)
                    .opacity(flipped ? 1 : 0)
                    .rotation3DEffect(.degrees(reduceMotion ? 0 : 180), axis: (x: 0, y: 1, z: 0))
            }
            .rotation3DEffect(.degrees(flipped && !reduceMotion ? 180 : 0), axis: (x: 0, y: 1, z: 0), perspective: 0.5)
        }
        .buttonStyle(.plain)
        .id(card.id)
        .transition(reduceMotion ? .opacity : .asymmetric(insertion: .move(edge: .trailing).combined(with: .opacity), removal: .move(edge: .leading).combined(with: .opacity)))
        .accessibilityLabel(flipped ? "\(card.back)" : "\(card.front)")
        .accessibilityHint(flipped ? "" : L("Tap to see the meaning"))
    }

    private func face(text: String, caption: String, hint: String?, note: String?) -> some View {
        VStack(spacing: 14) {
            Text(caption)
                .scaledFont(size: 12, weight: .medium)
                .foregroundStyle(tint)
                .textCase(.uppercase)
            Text(text)
                .scaledFont(size: 28, weight: .semibold)
                .foregroundStyle(colors.text)
                .multilineTextAlignment(.center)
                .minimumScaleFactor(0.6)
            if let note, !note.isEmpty {
                Text(note)
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textMuted)
            }
            if let hint {
                Text(hint)
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textMuted)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, minHeight: 300)
        .background(colors.glass, in: .rect(cornerRadius: 28))
        .overlay(RoundedRectangle(cornerRadius: 28).stroke(tint.opacity(0.5), lineWidth: 1.5))
        .shadow(color: tint.opacity(0.18), radius: 24)
    }

    @ViewBuilder
    private var controls: some View {
        if flipped {
            HStack(spacing: 12) {
                answerButton(L("Again"), symbol: "arrow.counterclockwise", fill: colors.secondary, correct: false)
                answerButton(L("Knew it"), symbol: "checkmark", fill: colors.success, correct: true)
            }
        } else {
            LearnPrimaryButton(title: L("Show meaning"), symbol: "arrow.2.squarepath", tint: tint) {
                if reduceMotion { flipped = true } else {
                    withAnimation(.spring(response: 0.45, dampingFraction: 0.8)) { flipped = true }
                }
            }
        }
    }

    private func answerButton(_ title: String, symbol: String, fill: Color, correct: Bool) -> some View {
        Button {
            if correct { Haptics.success(); knew += 1 } else { Haptics.warning(); again += 1 }
            onAnswer(cards[index], correct)
            if reduceMotion {
                flipped = false
                index += 1
            } else {
                withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) {
                    flipped = false
                    index += 1
                }
            }
        } label: {
            Label(title, systemImage: symbol)
                .scaledFont(size: 16, weight: .semibold)
                .foregroundStyle(ThemeColors.current.onPrimary)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(fill, in: .rect(cornerRadius: 14))
        }
        .buttonStyle(PressableButtonStyle())
    }

    private var endScreen: some View {
        VStack(spacing: 16) {
            Spacer()
            Image(systemName: "sparkles")
                .font(.system(size: 44))
                .foregroundStyle(colors.accent)
                .symbolEffect(.bounce, value: done)
            Text(L("Well done!"))
                .scaledFont(size: 22, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(String(format: L("You knew %d, and %d will come back soon."), knew, again))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
            Spacer()
            LearnPrimaryButton(title: L("Practise again"), symbol: "arrow.clockwise", tint: tint) {
                reset()
                restart()
            }
            Button(L("Done")) { dismiss() }
                .scaledFont(size: 16, weight: .semibold)
                .foregroundStyle(colors.textSecondary)
                .frame(minHeight: 44)
        }
        .onAppear { Haptics.success() }
    }

    private var emptyState: some View {
        VStack(spacing: 14) {
            Spacer()
            Image(systemName: "checkmark.seal.fill")
                .font(.system(size: 44))
                .foregroundStyle(colors.success)
            Text(L("All caught up"))
                .scaledFont(size: 22, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(L("No cards are due right now. Come back later, or take a quiz."))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
            Spacer()
            Button(L("Done")) { dismiss() }
                .scaledFont(size: 16, weight: .semibold)
                .foregroundStyle(colors.primary)
                .frame(minHeight: 44)
        }
    }
}
