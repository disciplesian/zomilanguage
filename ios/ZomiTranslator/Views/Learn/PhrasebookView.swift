import SwiftUI

/// Phrasebook topics.
struct PhrasebookView: View {
    @Environment(ThemeManager.self) private var theme
    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(L("Everyday phrases for church, the clinic, school and more."))
                        .scaledFont(size: 15)
                        .foregroundStyle(colors.textSecondary)
                        .padding(.bottom, 4)
                    ForEach(Phrasebook.topics.filter { $0.id != "christmas" || HolidaySeason.isChristmas() }) { topic in
                        NavigationLink(value: LearnRoute.phraseTopic(topic.id)) {
                            row(topic)
                        }
                        .buttonStyle(PressableButtonStyle())
                        .simultaneousGesture(TapGesture().onEnded { Haptics.selection() })
                    }
                }
                .padding(20)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
        }
        .navigationTitle(L("Phrasebook"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func row(_ topic: PhraseTopic) -> some View {
        let tint = Color(hexString: topic.color)
        return HStack(spacing: 14) {
            Image(systemName: topic.symbol)
                .font(.system(size: 20, weight: .medium))
                .foregroundStyle(tint)
                .frame(width: 44, height: 44)
                .background(tint.opacity(0.15), in: .rect(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 3) {
                Text(L(topic.name))
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(colors.text)
                Text(L(topic.blurb))
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            Spacer(minLength: 8)
            // The Christmas pack tracks practise instead of verified Zomi, which
            // awaits a fluent reviewer.
            Text(topic.id == "christmas"
                 ? String(format: L("%d of %d practised"), PhraseProgress.seenCount(topic), topic.phrases.count)
                 : "\(topic.phrases.count)")
                .scaledFont(size: 13, weight: .medium)
                .foregroundStyle(colors.textMuted)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(colors.textMuted)
        }
        .padding(14)
        .background(colors.glass, in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(colors.glassBorder, lineWidth: 1))
    }
}

/// One topic's phrases. Verified Zomi shows straight away; the rest is
/// translated on request through the verified-first engine and labelled.
struct PhraseTopicView: View {
    let topicId: String

    @Environment(ThemeManager.self) private var theme
    @State private var shown: [String: (text: String, source: ResultSource)] = [:]
    @State private var loading: Set<String> = []
    @State private var failed: Set<String> = []
    @State private var saveItem: CollectionsStore.NewItem?
    @State private var needsConsent = false

    private var colors: ThemeColors { theme.colors }
    private var topic: PhraseTopic? { Phrasebook.topics.first { $0.id == topicId } }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
            if let topic {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 8) {
                            Image(systemName: topic.id == "christmas" ? "sparkles" : "checkmark.seal.fill")
                                .foregroundStyle(colors.success)
                            Text(topic.id == "christmas"
                                 ? String(format: L("%d of %d practised"), PhraseProgress.seenCount(topic), topic.phrases.count)
                                 : String(format: L("%d of %d phrases verified"), topic.verifiedCount, topic.phrases.count))
                                .scaledFont(size: 13, weight: .medium)
                                .foregroundStyle(colors.textSecondary)
                        }
                        ForEach(topic.phrases) { phrase in
                            phraseCard(phrase)
                        }
                    }
                    .padding(20)
                    .frame(maxWidth: 640)
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .navigationTitle(L(topic?.name ?? "Phrasebook"))
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $saveItem) { SaveToCollectionSheet(item: $0) }
        .alert(L("AI translation is off"), isPresented: $needsConsent) {
            Button(L("OK"), role: .cancel) {}
        } message: {
            Text(L("This phrase isn't in the dictionary yet. Open Translate once and agree to AI translation to see it in Zomi."))
        }
    }

    private func result(for phrase: Phrase) -> (text: String, source: ResultSource)? {
        if let z = phrase.zomi { return (z, .verified) }
        return shown[phrase.id]
    }

    private func phraseCard(_ phrase: Phrase) -> some View {
        let res = result(for: phrase)
        return VStack(alignment: .leading, spacing: 10) {
            Text(phrase.english)
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .textSelection(.enabled)
            if let res {
                Text(res.text)
                    .scaledFont(size: 20, weight: .medium)
                    .foregroundStyle(colors.text)
                    .textSelection(.enabled)
                SourceBadge(source: res.source)
            } else if loading.contains(phrase.id) {
                HStack(spacing: 8) {
                    ProgressView().tint(colors.primary)
                    Text(L("Translating…"))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                }
                .frame(minHeight: 44)
            } else {
                Button {
                    Haptics.light()
                    reveal(phrase)
                } label: {
                    Label(failed.contains(phrase.id) ? L("Try again") : L("Show in Zomi"), systemImage: "translate")
                        .scaledFont(size: 15, weight: .semibold)
                        .foregroundStyle(colors.primary)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 44)
                        .background(colors.glassCyan, in: .capsule)
                        .overlay(Capsule().stroke(colors.glassCyanBorder, lineWidth: 1))
                }
                .buttonStyle(PressableButtonStyle())
            }
            HStack(spacing: 8) {
                LearnChipButton(title: L("Hear English"), symbol: "speaker.wave.2.fill", colors: colors) {
                    Haptics.light()
                    PhraseProgress.markSeen(phrase.id)
                    Speaker.speakEnglish(phrase.english)
                }
                if let res {
                    LearnChipButton(title: L("Save"), symbol: "bookmark.fill", colors: colors) {
                        Haptics.light()
                        saveItem = .init(front: res.text, back: phrase.english, from: "zomi", to: "english", source: res.source)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(colors.glass, in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(colors.glassBorder, lineWidth: 1))
    }

    private func reveal(_ phrase: Phrase) {
        // 1. Verified dictionary on the phone.
        if let hit = DictionaryData.instantTranslation(phrase.english, zomiToEnglish: false) {
            shown[phrase.id] = (hit.text, .verified)
            return
        }
        // 2. The shared engine, only after the person agreed to AI translation.
        guard UserDefaults.standard.bool(forKey: "ai_consent_given") else {
            needsConsent = true
            return
        }
        loading.insert(phrase.id)
        failed.remove(phrase.id)
        Task {
            var output = ""
            var source: ResultSource = .ai
            var ok = false
            for await event in TranslationService.shared.stream(text: phrase.english, sourceLanguage: "english", targetLanguage: "zomi", extraGlossary: [:]) {
                switch event {
                case .done(let text, _, _, _, let info):
                    output = text
                    source = info.source
                    ok = true
                case .failure:
                    ok = false
                default:
                    break
                }
            }
            loading.remove(phrase.id)
            let trimmed = output.trimmingCharacters(in: .whitespacesAndNewlines)
            if ok && !trimmed.isEmpty {
                shown[phrase.id] = (trimmed, source)
                PhraseProgress.markSeen(phrase.id)
                Haptics.success()
            } else {
                failed.insert(phrase.id)
                Haptics.error()
            }
        }
    }
}

/// Remembers which phrasebook phrases the person has practised (heard or
/// revealed), so the seasonal Christmas pack can show progress.
@MainActor
enum PhraseProgress {
    private static let key = "phrasebook_seen"

    private static var seen: Set<String> {
        Set(UserDefaults.standard.stringArray(forKey: key) ?? [])
    }

    /// How many of the topic's phrases have been practised on this device.
    static func seenCount(_ topic: PhraseTopic) -> Int {
        seen.filter { $0.hasPrefix("\(topic.id)-") }.count
    }

    static func markSeen(_ phraseId: String) {
        var current = seen
        guard current.insert(phraseId).inserted else { return }
        UserDefaults.standard.set(Array(current).sorted(), forKey: key)
    }
}
