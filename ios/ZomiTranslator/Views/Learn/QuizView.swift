import SwiftUI

/// Ten multiple-choice questions, alternating Zomi → English and English → Zomi.
struct QuizView: View {
    let topic: String?

    @Environment(ThemeManager.self) private var theme
    @Environment(LearnStore.self) private var learn
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var questions: [LearnLibrary.Question] = []
    @State private var index = 0
    @State private var picked: String?
    @State private var correctIds: [String] = []
    @State private var wrongIds: [String] = []
    @State private var finished = false

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
            VStack(spacing: 18) {
                if finished {
                    resultScreen
                } else if index < questions.count {
                    question(questions[index])
                }
            }
            .padding(20)
            .frame(maxWidth: 560)
        }
        .navigationTitle(L("Quiz"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { if questions.isEmpty { start() } }
    }

    private func start() {
        var words = LearnLibrary.pool
        if let topic {
            let t = LearnLibrary.words(topic: topic)
            if t.count >= 4 { words = t }
        }
        questions = LearnLibrary.quiz(words: words, count: 10)
        index = 0
        picked = nil
        correctIds = []
        wrongIds = []
        finished = false
    }

    private func question(_ q: LearnLibrary.Question) -> some View {
        VStack(spacing: 18) {
            VStack(spacing: 6) {
                ProgressView(value: Double(index), total: Double(questions.count))
                    .tint(colors.accent)
                Text(String(format: L("Question %d of %d"), index + 1, questions.count))
                    .scaledFont(size: 13, weight: .medium)
                    .foregroundStyle(colors.textSecondary)
            }

            VStack(spacing: 10) {
                Text(q.direction == .toEnglish ? L("What does this mean in English?") : L("How do you say this in Zomi?"))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
                    .multilineTextAlignment(.center)
                Text(q.prompt)
                    .scaledFont(size: 28, weight: .semibold)
                    .foregroundStyle(colors.text)
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.6)
            }
            .padding(24)
            .frame(maxWidth: .infinity, minHeight: 170)
            .background(colors.glass, in: .rect(cornerRadius: 24))
            .overlay(RoundedRectangle(cornerRadius: 24).stroke(colors.glassYellowBorder, lineWidth: 1))

            VStack(spacing: 10) {
                ForEach(q.options, id: \.self) { option in
                    optionButton(option, q: q)
                }
            }

            Spacer(minLength: 0)

            if picked != nil {
                LearnPrimaryButton(title: index + 1 < questions.count ? L("Next") : L("See results"), symbol: "arrow.right", tint: colors.accent) {
                    next()
                }
                .transition(.opacity)
            }
        }
        .id(q.id)
    }

    private func optionButton(_ option: String, q: LearnLibrary.Question) -> some View {
        let isAnswer = option == q.answer
        let isPicked = option == picked
        let showState = picked != nil
        let border: Color = showState && isAnswer ? colors.success : (showState && isPicked ? colors.error : colors.glassBorder)
        return Button {
            guard picked == nil else { return }
            if reduceMotion { picked = option } else { withAnimation(.easeOut(duration: 0.2)) { picked = option } }
            if isAnswer {
                Haptics.success()
                correctIds.append(q.word.id)
            } else {
                Haptics.error()
                wrongIds.append(q.word.id)
            }
        } label: {
            HStack {
                Text(option)
                    .scaledFont(size: 16, weight: .medium)
                    .foregroundStyle(colors.text)
                    .multilineTextAlignment(.leading)
                Spacer()
                if showState && isAnswer {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(colors.success)
                } else if showState && isPicked {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(colors.error)
                }
            }
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background((showState && isAnswer ? colors.success.opacity(0.12) : colors.glass), in: .rect(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(border, lineWidth: 1.5))
        }
        .buttonStyle(PressableButtonStyle())
        .disabled(picked != nil && !isPicked && !isAnswer)
    }

    private func next() {
        picked = nil
        if index + 1 < questions.count {
            if reduceMotion { index += 1 } else { withAnimation(.easeInOut(duration: 0.25)) { index += 1 } }
        } else {
            learn.recordQuiz(correctIds: correctIds, wrongIds: wrongIds, total: questions.count)
            finished = true
        }
    }

    private var resultScreen: some View {
        VStack(spacing: 16) {
            Spacer()
            ZStack {
                Circle().stroke(colors.glassBorder, lineWidth: 8)
                Circle()
                    .trim(from: 0, to: Double(correctIds.count) / Double(max(questions.count, 1)))
                    .stroke(colors.accent, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Text("\(correctIds.count)/\(questions.count)")
                    .scaledFont(size: 28, weight: .semibold)
                    .foregroundStyle(colors.text)
            }
            .frame(width: 140, height: 140)
            Text(correctIds.count >= questions.count - 2 ? L("Excellent!") : L("Good practice!"))
                .scaledFont(size: 22, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(String(format: L("+%d points. Words you missed come back in your flashcards."), correctIds.count + 5))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
            Spacer()
            LearnPrimaryButton(title: L("New quiz"), symbol: "arrow.clockwise", tint: colors.accent) { start() }
            Button(L("Done")) { dismiss() }
                .scaledFont(size: 16, weight: .semibold)
                .foregroundStyle(colors.textSecondary)
                .frame(minHeight: 44)
        }
        .onAppear { Haptics.success() }
    }
}
