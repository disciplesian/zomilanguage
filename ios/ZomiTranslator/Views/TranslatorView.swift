import SwiftUI

/// Main Translate screen: Zomi ⇄ English with instant dictionary words,
/// streaming sentences, and a keyboard that never gets in the way.
/// Phones stack input over output; iPad and wide windows show them side by side.
struct TranslatorView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(TranslationStore.self) private var translationStore
    @Environment(AppRouter.self) private var router
    @Environment(NetworkMonitor.self) private var network
    @Environment(AuthManager.self) private var auth
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var viewModel = TranslatorViewModel()
    @FocusState private var inputFocused: Bool

    @State private var toast: String?
    @State private var swapTurns = 0.0
    @State private var shareItems: ShareItems?
    @State private var community: CommunityTarget?
    @State private var saveItem: CollectionsStore.NewItem?
    @State private var exportJob: ExportJobItem?
    @State private var showVoice = false
    @State private var showCamera = false
    @State private var showConversation = false
    @State private var showDocuments = false

    private var colors: ThemeColors { theme.colors }
    private var isWide: Bool { sizeClass == .regular }
    private var guestCharLimit: Int? { auth.isSignedIn ? nil : 500 }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true)
                .onTapGesture { inputFocused = false }

            ScrollView {
                VStack(spacing: 14) {
                    header
                    AnnouncementBanner()
                    if theme.isChristmasSeason && theme.showsGreetingCard && theme.decorations != .off {
                        ChristmasGreetingCard { phrase in
                            inputFocused = false
                            viewModel.translationStore = translationStore
                            viewModel.isZomiToEnglish = false
                            viewModel.inputText = phrase
                            viewModel.translateNow()
                        } onClose: {
                            withAnimation(.easeInOut(duration: 0.25)) { theme.showsGreetingCard = false }
                        }
                        .transition(.opacity.combined(with: .move(edge: .top)))
                    }
                    if !network.isOnline { offlineNote }
                    languageSelector
                    quickActions
                    if isWide {
                        HStack(alignment: .top, spacing: 16) {
                            inputCard
                            outputCard
                        }
                    } else {
                        inputCard
                        outputCard
                    }
                    if let left = viewModel.freeWordsLeft, left > 0, !auth.isSignedIn {
                        freeWordsNote(left)
                    }
                }
                .padding(.horizontal, isWide ? 32 : 16)
                .padding(.bottom, 32)
                .frame(maxWidth: isWide ? 1100 : .infinity)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.immediately)

            if let toast {
                VStack {
                    Spacer()
                    Text(toast)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(ThemeColors.current.onPrimary)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 10)
                        .background(ThemeColors.current.success, in: Capsule())
                        .padding(.bottom, 24)
                        .accessibilityAddTraits(.isStaticText)
                }
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .allowsHitTesting(false)
            }
        }
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(L("Done")) {
                    inputFocused = false
                    viewModel.translateNow()
                }
                .fontWeight(.semibold)
            }
        }
        .onAppear {
            viewModel.translationStore = translationStore
            if ScreenshotDemo.isActive && viewModel.inputText.isEmpty {
                // Demo sentence; its saved translation answers instantly, with no network.
                viewModel.isZomiToEnglish = false
                viewModel.inputText = ScreenshotDemo.translateInput
                viewModel.translateNow()
            }
            consumePendingText()
        }
        .onDisappear { inputFocused = false }
        .onChange(of: router.focusRequest) { _, _ in
            if router.selectedTab == .translate { inputFocused = true }
        }
        .sheet(item: $shareItems) { item in
            ShareSheet(items: item.items)
        }
        .sheet(item: $community) { target in
            CommunitySheet(target: target)
                .environment(theme)
        }
        .sheet(item: $saveItem) { SaveToCollectionSheet(item: $0) }
        .sheet(item: $exportJob) { ExportSheet(job: $0.job) }
        .sheet(isPresented: $showVoice) {
            VoiceInputView(sourceLanguage: viewModel.sourceLanguage) { text in
                viewModel.inputText = text
                viewModel.translateNow()
            }
        }
        .sheet(isPresented: $showDocuments) {
            DocumentsView()
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraTranslateView(isZomiToEnglishInitially: viewModel.isZomiToEnglish) { text in
                if !text.isEmpty {
                    viewModel.inputText = text
                    viewModel.translateNow()
                }
            }
            .environment(theme)
        }
        .fullScreenCover(isPresented: $showConversation) {
            ConversationView(onSaveTurn: { sourceText, translatedText, sourceLang, targetLang, source in
                translationStore.save(SavedTranslation(
                    sourceText: sourceText,
                    translatedText: translatedText,
                    sourceLanguage: sourceLang,
                    targetLanguage: targetLang,
                    confidence: 90,
                    model: nil
                ))
            })
            .environment(theme)
        }
        .onChange(of: router.pendingText) { _, _ in consumePendingText() }
    }

    /// Text sent by the widget, Siri or a link: fill the box and translate.
    private func consumePendingText() {
        guard let text = router.pendingText, !text.isEmpty else { return }
        router.pendingText = nil
        viewModel.translationStore = translationStore
        viewModel.inputText = guestCharLimit.map { String(text.prefix($0)) } ?? text
        viewModel.translateNow()
    }

    // MARK: - Header

    private var header: some View {
        BrandHeader(title: L("Zomi Translator"), subtitle: "Zomi \u{21C4} English")
    }

    private var offlineNote: some View {
        HStack(spacing: 10) {
            Image(systemName: "wifi.slash")
                .accessibilityHidden(true)
            Text(L("Offline: dictionary words still work."))
                .font(.subheadline.weight(.medium))
            Spacer(minLength: 0)
        }
        .foregroundStyle(colors.warning)
        .padding(12)
        .background(colors.warning.opacity(0.12), in: .rect(cornerRadius: 12))
        .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(colors.warning.opacity(0.35), lineWidth: 1) }
    }

    private func freeWordsNote(_ left: Int) -> some View {
        Text("Free today: \(left) words left")
            .font(.footnote.weight(.medium))
            .foregroundStyle(colors.textMuted)
            .frame(maxWidth: .infinity, alignment: .center)
    }

    // MARK: - Language selector

    private var languageSelector: some View {
        GlassCard(variant: .cyan, glow: true, padding: 8, colors: colors, isDark: true) {
            HStack(spacing: 8) {
                languagePill(viewModel.sourceLabel, highlighted: false)

                Button {
                    Haptics.medium()
                    inputFocused = false
                    if reduceMotion {
                        viewModel.swapLanguages()
                    } else {
                        withAnimation(.spring(response: 0.35, dampingFraction: 0.7)) {
                            swapTurns += 180
                            viewModel.swapLanguages()
                        }
                    }
                } label: {
                    Image(systemName: "arrow.left.arrow.right")
                        .font(.body.weight(.bold))
                        .foregroundStyle(colors.onPrimary)
                        .rotationEffect(.degrees(swapTurns))
                        .frame(width: 48, height: 48)
                        .background(colors.primary, in: Circle())
                }
                .buttonStyle(PressableButtonStyle())
                .accessibilityLabel(L("Swap languages"))
                .accessibilityHint("Now translating \(viewModel.sourceLabel) to \(viewModel.targetLabel)")

                languagePill(viewModel.targetLabel, highlighted: true)
            }
        }
    }

    private func languagePill(_ title: String, highlighted: Bool) -> some View {
        Text(title)
            .font(.headline)
            .foregroundStyle(highlighted ? ThemeColors.current.primary : colors.text)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(colors.primary.opacity(highlighted ? 0.14 : 0.06), in: .rect(cornerRadius: 12))
            .contentTransition(.opacity)
    }

    // MARK: - Ways to translate

    /// Documents, camera and conversation: the bigger jobs, one tap away.
    private var quickActions: some View {
        HStack(spacing: 10) {
            quickTile("doc.richtext", label: "Documents") { showDocuments = true }
            quickTile("camera.viewfinder", label: "Camera") { showCamera = true }
            quickTile("person.2.wave.left.fill", label: "Conversation") { showConversation = true }
        }
    }

    private func quickTile(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.light()
            inputFocused = false
            action()
        } label: {
            VStack(spacing: 6) {
                Image(systemName: symbol)
                    .font(.body)
                    .foregroundStyle(colors.primary)
                Text(L(label))
                    .scaledFont(size: 13, weight: .medium)
                    .foregroundStyle(colors.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(colors.glass, in: .rect(cornerRadius: 14))
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1) }
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(L(label))
    }

    // MARK: - Input card

    private var inputCard: some View {
        GlassCard(variant: .purple, colors: colors, isDark: true) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(viewModel.sourceLabel)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(colors.text)
                    Spacer()
                    iconButton("mic.fill", label: "Speak") { showVoice = true }
                    iconButton("doc.on.clipboard", label: "Paste") { pasteFromClipboard() }
                    if !viewModel.inputText.isEmpty {
                        iconButton("xmark.circle.fill", label: "Clear text") {
                            Haptics.light()
                            viewModel.clear()
                        }
                        .transition(.scale.combined(with: .opacity))
                    }
                }

                TextField(
                    L("Type or paste text"),
                    text: Binding(
                        get: { viewModel.inputText },
                        set: { newValue in
                            if let limit = guestCharLimit, newValue.count > limit {
                                viewModel.inputText = String(newValue.prefix(limit))
                            } else {
                                viewModel.inputText = newValue
                            }
                        }
                    ),
                    axis: .vertical
                )
                .font(.title3)
                .foregroundStyle(colors.text)
                .lineLimit(isWide ? 8...16 : 3...10)
                .focused($inputFocused)
                .autocorrectionDisabled(true)
                .textInputAutocapitalization(.never)
                .keyboardType(.default)
                .submitLabel(.done)
                .accessibilityLabel("Text to translate from \(viewModel.sourceLabel)")

                HStack {
                    if let limit = guestCharLimit {
                        Text("\(viewModel.inputText.count)/\(limit)")
                    } else {
                        Text("\(viewModel.inputText.count)")
                    }
                    Spacer()
                    Text("\(viewModel.wordCount) \(viewModel.wordCount == 1 ? "word" : "words")")
                }
                .font(.caption)
                .foregroundStyle(colors.textMuted)
                .monospacedDigit()
            }
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: viewModel.inputText.isEmpty)
    }

    // MARK: - Output card

    private var outputCard: some View {
        GlassCard(variant: .green, glow: true, colors: colors, isDark: true) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Text(viewModel.targetLabel)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(colors.text)
                    if viewModel.resultSource == .ai, !viewModel.outputText.isEmpty, viewModel.errorText == nil {
                        SourceBadge(source: .ai)
                            .transition(.opacity)
                    }
                    Spacer()
                    if hasResult {
                        Menu {
                            Button("Share as image", systemImage: "photo") { shareAsImage() }
                            Button("Share as text", systemImage: "text.alignleft") { shareAsText() }
                            Button(L("Export"), systemImage: "doc.richtext") { exportResult() }
                        } label: {
                            Image(systemName: "square.and.arrow.up")
                                .font(.body)
                                .foregroundStyle(colors.textSecondary)
                                .frame(width: 44, height: 44)
                        }
                        .accessibilityLabel(L("Share"))
                        iconButton("bookmark", label: "Save") { saveResult() }
                        iconButton("doc.on.doc", label: "Copy") { copyOutput() }
                    }
                }

                if let level = viewModel.confidenceLevel {
                    ConfidencePill(level: level)
                        .transition(.opacity)
                }

                outputContent

                if hasResult {
                    verifiedWordsLine
                }

                if viewModel.confidenceLevel == .low {
                    lowConfidenceNote
                }

                if !viewModel.alternatives.isEmpty && !viewModel.isStreaming && viewModel.errorText == nil {
                    alternativesSection
                }

                if hasResult, let coverage = viewModel.coverage, !coverage.missing.isEmpty, viewModel.isZomiToEnglish {
                    coverageSection(coverage)
                }

                if hasResult {
                    Button {
                        Haptics.light()
                        community = CommunityTarget(
                            mode: .report,
                            sourceText: viewModel.inputText.trimmingCharacters(in: .whitespacesAndNewlines),
                            translatedText: viewModel.outputText,
                            sourceLang: viewModel.sourceLanguage,
                            targetLang: viewModel.targetLanguage
                        )
                    } label: {
                        Label(L("Suggest a better translation"), systemImage: "flag")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(colors.textSecondary)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 44)
                            .background(colors.surface, in: Capsule())
                    }
                    .buttonStyle(PressableButtonStyle())
                }
            }
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: viewModel.resultSource)
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: viewModel.confidenceLevel)
        // Underlined verified words are links into the Dictionary tab.
        .environment(\.openURL, OpenURLAction { url in
            guard url.scheme == "zomitranslator" else { return .systemAction }
            Haptics.light()
            inputFocused = false
            router.handle(url: url)
            return .handled
        })
    }

    // MARK: - Translation quality

    /// Words of the result found in the verified dictionary, counted once each.
    private var verifiedWords: [String] {
        guard hasResult else { return [] }
        let zomi = !viewModel.isZomiToEnglish
        var seen = Set<String>()
        return viewModel.outputText
            .split(whereSeparator: { $0.isWhitespace })
            .map { String($0).trimmingCharacters(in: .punctuationCharacters) }
            .filter { DictionaryData.isVerifiedWord($0, zomi: zomi) && seen.insert($0.lowercased()).inserted }
    }

    /// The result with verified words underlined in green; each opens its dictionary entry.
    private var underlinedOutput: AttributedString {
        let zomi = !viewModel.isZomiToEnglish
        var result = AttributedString()
        let text = viewModel.outputText
        var current = ""
        func flushWord() {
            guard !current.isEmpty else { return }
            let core = current.trimmingCharacters(in: .punctuationCharacters)
            var piece = AttributedString(current)
            if !core.isEmpty, DictionaryData.isVerifiedWord(core, zomi: zomi),
               let range = piece.range(of: core),
               let q = core.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
               let url = URL(string: "zomitranslator://dictionary?q=\(q)") {
                piece[range].link = url
                piece[range].underlineStyle = Text.LineStyle(pattern: .solid, color: ThemeColors.current.success)
                piece[range].foregroundColor = colors.text
            }
            result += piece
            current = ""
        }
        for ch in text {
            if ch.isWhitespace {
                flushWord()
                result += AttributedString(String(ch))
            } else {
                current.append(ch)
            }
        }
        flushWord()
        return result
    }

    @ViewBuilder
    private var verifiedWordsLine: some View {
        let count = verifiedWords.count
        if count > 0 {
            Label {
                Text(count == 1 ? L("1 verified word") : String(format: L("%d verified words"), count))
                    .font(.footnote.weight(.medium))
            } icon: {
                Image(systemName: "checkmark.circle.fill")
            }
            .foregroundStyle(ThemeColors.current.success)
            .accessibilityHint(L("Underlined words open in the dictionary"))
        }
    }

    private var lowConfidenceNote: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "hand.raised.fill")
                .font(.footnote)
                .foregroundStyle(colors.warning)
                .accessibilityHidden(true)
            Text(L("This one may not be exact. Please double-check it with a fluent speaker, or suggest a better translation below."))
                .font(.footnote)
                .foregroundStyle(colors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(colors.warning.opacity(0.1), in: .rect(cornerRadius: 12))
        .accessibilityElement(children: .combine)
    }

    /// The words the dictionary is missing, each one tap away from a suggestion.
    private func coverageSection(_ coverage: Coverage) -> some View {
        VStack(alignment: .leading, spacing: 8) {
                Text(L("Not in the dictionary yet. Tap to suggest:"))
                    .font(.caption)
                    .foregroundStyle(colors.textMuted)
                FlowRow(spacing: 6) {
                    ForEach(coverage.missing.prefix(8), id: \.self) { word in
                        Button {
                            Haptics.light()
                            community = CommunityTarget(mode: .suggestWord, sourceText: word, translatedText: "", sourceLang: "zomi", targetLang: "english")
                        } label: {
                            Label(word, systemImage: "plus")
                                .font(.footnote)
                                .foregroundStyle(colors.text)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 36)
                                .background(ThemeColors.current.accent.opacity(0.14), in: Capsule())
                                .overlay { Capsule().strokeBorder(ThemeColors.current.accent.opacity(0.4), lineWidth: 1) }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(L("Suggest a word")): \(word)")
                    }
                }
        }
        .accessibilityElement(children: .contain)
    }

    private var hasResult: Bool {
        !viewModel.outputText.isEmpty && viewModel.errorText == nil && !viewModel.isStreaming
    }

    @ViewBuilder
    private var outputContent: some View {
        if viewModel.isTranslating && viewModel.outputText.isEmpty {
            HStack(spacing: 10) {
                TypingDotsIndicator(color: colors.accent, dotSize: 8)
                Text(viewModel.isConnecting ? "Connecting\u{2026}" : "Translating\u{2026}")
                    .font(.subheadline)
                    .foregroundStyle(colors.textSecondary)
            }
            .frame(maxWidth: .infinity, minHeight: 70)
        } else if let error = viewModel.errorText {
            VStack(spacing: 12) {
                Image(systemName: viewModel.isLimitNotice ? "sparkles" : "exclamationmark.circle")
                    .font(.title3)
                    .foregroundStyle(viewModel.isLimitNotice ? colors.primary : colors.warning)
                    .accessibilityHidden(true)
                Text(error)
                    .font(.subheadline)
                    .foregroundStyle(colors.textSecondary)
                    .multilineTextAlignment(.center)
                HStack(spacing: 10) {
                    if viewModel.isLimitNotice {
                        pillButton("Sign in", filled: true) { router.open(.settings) }
                    } else {
                        pillButton("Try again", filled: false) { viewModel.retry() }
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
        } else {
            Group {
                if viewModel.outputText.isEmpty {
                    Text(L("Translation appears here"))
                        .foregroundStyle(colors.textMuted)
                } else if hasResult {
                    Text(underlinedOutput)
                        .foregroundStyle(colors.text)
                        .tint(colors.text)
                        .textSelection(.enabled)
                } else {
                    Text(viewModel.outputText)
                        .foregroundStyle(colors.text)
                        .textSelection(.enabled)
                }
            }
            .font(.title3)
            .frame(maxWidth: .infinity, minHeight: 70, alignment: .topLeading)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.12), value: viewModel.outputText)
            .accessibilityLabel(viewModel.outputText.isEmpty ? "No translation yet" : "Translation: \(viewModel.outputText)")
        }
    }

    private var alternativesSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L("Other ways to say it"))
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(colors.text)
            VStack(spacing: 0) {
                ForEach(Array(viewModel.alternatives.enumerated()), id: \.offset) { index, alternative in
                    if index > 0 {
                        Divider().overlay(colors.glassBorder)
                    }
                    Button {
                        Haptics.light()
                        viewModel.promoteAlternative(alternative)
                    } label: {
                        HStack(spacing: 12) {
                            Text(alternative)
                                .font(.system(size: 15))
                                .foregroundStyle(colors.text)
                                .multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Image(systemName: "chevron.right")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(colors.textMuted)
                                .accessibilityHidden(true)
                        }
                        .padding(.horizontal, 14)
                        .frame(minHeight: 48)
                        .contentShape(.rect)
                    }
                    .buttonStyle(PressableButtonStyle())
                    .accessibilityHint(L("Use this translation"))
                }
            }
            .background(colors.surface, in: .rect(cornerRadius: 14))
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1) }
        }
    }

    // MARK: - Small components

    private func iconButton(_ systemImage: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.body)
                .foregroundStyle(colors.textSecondary)
                .frame(width: 44, height: 44)
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(L(label))
    }

    private func pillButton(_ title: String, filled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(L(title))
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(filled ? ThemeColors.current.onPrimary : colors.text)
                .padding(.horizontal, 20)
                .frame(minHeight: 44)
                .background(filled ? AnyShapeStyle(colors.primary) : AnyShapeStyle(colors.surface), in: Capsule())
        }
        .buttonStyle(PressableButtonStyle())
    }

    // MARK: - Actions

    private func saveResult() {
        Haptics.light()
        saveItem = .init(
            front: viewModel.inputText,
            back: viewModel.outputText,
            from: viewModel.sourceLanguage,
            to: viewModel.targetLanguage,
            source: viewModel.resultSource ?? .ai
        )
    }

    private func exportResult() {
        let row = ExportRow(
            front: viewModel.inputText.trimmingCharacters(in: .whitespacesAndNewlines),
            back: viewModel.outputText.trimmingCharacters(in: .whitespacesAndNewlines),
            from: viewModel.sourceLanguage,
            to: viewModel.targetLanguage,
            source: ExportRowSource(viewModel.resultSource),
            at: Date()
        )
        exportJob = ExportJobItem(job: ExportJob(kind: .single, title: "\(viewModel.sourceLabel) → \(viewModel.targetLabel)", rows: [row]))
    }

    private func showToast(_ message: String) {
        withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.8)) { toast = L(message) }
        Task {
            try? await Task.sleep(for: .seconds(1.6))
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.25)) { toast = nil }
        }
    }

    private func copyOutput() {
        guard hasResult else { return }
        UIPasteboard.general.string = viewModel.outputText
        Haptics.success()
        showToast("Copied")
    }

    private func pasteFromClipboard() {
        guard let text = UIPasteboard.general.string, !text.isEmpty else { return }
        viewModel.inputText = guestCharLimit.map { String(text.prefix($0)) } ?? text
        Haptics.success()
    }

    private func shareAsText() {
        guard hasResult else { return }
        let message = "\(viewModel.sourceLabel): \(viewModel.inputText)\n\n\(viewModel.targetLabel): \(viewModel.outputText)\n\nTranslated with Zomi Translator"
        shareItems = ShareItems(items: [message])
    }

    private func shareAsImage() {
        guard hasResult else { return }
        let card = TranslationShareCard(
            sourceLabel: viewModel.sourceLabel,
            targetLabel: viewModel.targetLabel,
            sourceText: viewModel.inputText.trimmingCharacters(in: .whitespacesAndNewlines),
            translatedText: viewModel.outputText
        )
        let renderer = ImageRenderer(content: card)
        renderer.scale = 3
        if let image = renderer.uiImage {
            shareItems = ShareItems(items: [image])
        } else {
            shareAsText()
        }
    }
}

/// Identifiable wrapper so a sheet can present share items.
struct ShareItems: Identifiable {
    let id = UUID()
    let items: [Any]
}

/// Branded image card for sharing a translation.
struct TranslationShareCard: View {
    let sourceLabel: String
    let targetLabel: String
    let sourceText: String
    let translatedText: String

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 10) {
                BrandMark(size: 34)
                Text("ZOMI TRANSLATOR")
                    .scaledFont(size: 15, weight: .heavy)
                    .tracking(1)
                    .foregroundStyle(Color(hex: 0x1D2848))
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(sourceLabel.uppercased())
                    .scaledFont(size: 12, weight: .bold)
                    .foregroundStyle(Color(hex: 0x1D2848).opacity(0.55))
                Text(sourceText)
                    .scaledFont(size: 20)
                    .foregroundStyle(Color(hex: 0x1D2848).opacity(0.85))
            }
            Rectangle().fill(Color(hex: 0xE6DED0)).frame(height: 1)
            VStack(alignment: .leading, spacing: 6) {
                Text(targetLabel.uppercased())
                    .scaledFont(size: 12, weight: .bold)
                    .foregroundStyle(Color(hex: 0xC7303E))
                Text(translatedText)
                    .scaledFont(size: 26, weight: .semibold)
                    .foregroundStyle(Color(hex: 0x1D2848))
            }
            Text("zomitranslator.com")
                .scaledFont(size: 12, weight: .medium)
                .foregroundStyle(Color(hex: 0xD99A2B))
        }
        .padding(28)
        .frame(width: 400, alignment: .leading)
        .background(Color(hex: 0xF6F1E8))
    }
}

/// Wrapping row for chips (alternatives).
struct FlowRow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(ProposedViewSize(width: maxWidth, height: nil))
            if x > 0 && x + size.width > maxWidth {
                y += rowHeight + spacing
                x = 0
                rowHeight = 0
            }
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: min(widest, maxWidth), height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
            if x > bounds.minX && x + size.width > bounds.maxX {
                y += rowHeight + spacing
                x = bounds.minX
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: min(size.width, bounds.width), height: size.height))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}

/// UIKit share sheet wrapper.
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
