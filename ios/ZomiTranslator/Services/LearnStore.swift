import Foundation

/// Learn progress on this phone, merged with the account when signed in:
/// pulled once per sign-in, pushed ~2s after each change. Same keys (`w:<english>`)
/// as the other apps, so a streak and flashcard boxes follow the person.
@Observable
final class LearnStore {
    private(set) var progress: LearnProgress = .empty
    private(set) var today: String = LearnRules.localDay()

    @ObservationIgnored private weak var auth: AuthManager?
    @ObservationIgnored private var pushTask: Task<Void, Never>?
    @ObservationIgnored private var pulledFor: String?
    @ObservationIgnored private var dirty = false

    private static let fileName = "learn-progress-v1.json"

    init() {
        progress = LearnRules.sanitize(AccountData.readJSON(Self.fileName))
    }

    func attach(auth: AuthManager) {
        self.auth = auth
    }

    // MARK: Derived

    var streak: Int { LearnRules.streak(progress.days, today: today) }
    var todayXp: Int { progress.days[today] ?? 0 }
    var learnedCount: Int { progress.cards.values.filter { $0.box >= 2 }.count }
    var dueCount: Int { LearnLibrary.dueCount(cards: progress.cards, now: LearnRules.nowMs()) }

    /// Practice on each of the last 7 days, oldest first.
    var week: [(date: Date, done: Bool)] {
        LearnRules.lastWeek().map { ($0, (progress.days[LearnRules.localDay($0)] ?? 0) > 0) }
    }

    func refreshDay() {
        let d = LearnRules.localDay()
        if d != today { today = d }
    }

    // MARK: Actions

    /// One flashcard answer: moves the card and earns 2 points (1 when missed).
    func recordReview(wordId: String, correct: Bool) {
        update { p in
            var p = p
            p.cards[wordId] = LearnRules.review(p.cards[wordId], correct: correct, now: LearnRules.nowMs())
            return Self.addXp(p, correct ? 2 : 1)
        }
    }

    /// A finished quiz: 1 point per right answer plus 5 for finishing.
    func recordQuiz(correctIds: [String], wrongIds: [String], total: Int) {
        let score = correctIds.count
        update { p in
            var p = p
            let now = LearnRules.nowMs()
            // A wrong answer sends the word back to learning; a right one only
            // introduces it, so the quiz never skips spaced review.
            for id in wrongIds { p.cards[id] = LearnRules.review(p.cards[id], correct: false, now: now) }
            for id in correctIds where p.cards[id] == nil { p.cards[id] = LearnRules.review(nil, correct: true, now: now) }
            let pct = total > 0 ? Int((Double(score) / Double(total) * 100).rounded()) : 0
            p.quizBest = max(p.quizBest, pct)
            return Self.addXp(p, score + 5)
        }
    }

    private static func addXp(_ p: LearnProgress, _ xp: Int) -> LearnProgress {
        var p = p
        let day = LearnRules.localDay()
        p.xp += xp
        p.days[day, default: 0] += xp
        return p
    }

    private func update(_ fn: (LearnProgress) -> LearnProgress) {
        refreshDay()
        var next = fn(progress)
        let s = LearnRules.streak(next.days, today: LearnRules.localDay())
        if s > next.best { next.best = s }
        dirty = true
        apply(next)
    }

    private func apply(_ next: LearnProgress) {
        progress = next
        AccountData.write(progress, to: Self.fileName)
        if dirty { schedulePush() }
    }

    // MARK: Sync

    /// Pull once per sign-in and merge both ways.
    func syncOnSignIn() async {
        guard !ScreenshotDemo.isActive, let auth, let userId = auth.user?.id else {
            if auth?.user == nil { pulledFor = nil }
            return
        }
        guard pulledFor != userId, let token = await auth.getAccessToken() else { return }
        pulledFor = userId
        guard let saved = await AccountData.send("GET", path: "/learn/progress", token: token, field: "progress") else {
            pulledFor = nil
            return
        }
        dirty = true
        apply(LearnRules.merge(progress, LearnRules.sanitize(saved)))
    }

    private func schedulePush() {
        guard auth?.isSignedIn == true, !ScreenshotDemo.isActive else { return }
        pushTask?.cancel()
        pushTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(2000))
            guard !Task.isCancelled, let self, let auth = self.auth, let token = await auth.getAccessToken() else { return }
            guard let body = LearnRules.jsonObject(self.progress),
                  let merged = await AccountData.send("PUT", path: "/learn/progress", token: token, field: "progress", body: body) else { return }
            self.dirty = false
            self.apply(LearnRules.merge(self.progress, LearnRules.sanitize(merged)))
        }
    }

    func signedOut() {
        pulledFor = nil
        pushTask?.cancel()
    }
}
