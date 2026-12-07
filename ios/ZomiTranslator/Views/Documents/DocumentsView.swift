import SwiftUI
import PhotosUI
import UniformTypeIdentifiers

/// The documents library: every uploaded document, this week's allowance,
/// and the flow that adds a new one (paste, file, or photos of pages).
struct DocumentsView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(AuthManager.self) private var auth
    @Environment(\.dismiss) private var dismiss

    @State private var documents: [DocumentSummary] = []
    @State private var allowance: DocumentAllowance?
    @State private var isLoading = true
    @State private var errorText: String?
    @State private var showNew = false
    @State private var openRecord: DocumentRecord?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: true, showOrbs: true)
                if !auth.isSignedIn {
                    guestGate
                } else {
                    library
                }
            }
            .navigationTitle(L("Documents"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Close")) { dismiss() }
                }
                if auth.isSignedIn {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            Haptics.light()
                            showNew = true
                        } label: {
                            Image(systemName: "plus")
                        }
                        .accessibilityLabel(L("New document"))
                    }
                }
            }
            .task { await reload() }
            .sheet(isPresented: $showNew) {
                NewDocumentSheet(onCreated: { created in
                    showNew = false
                    Task {
                        await reload()
                        if let id = created.first?.id {
                            openRecord = try? await DocumentsService.shared.get(id: id)
                        }
                    }
                })
            }
            .sheet(item: $openRecord) { record in
                NavigationStack {
                    DocumentDetailView(record: record, onChanged: { Task { await reload() } })
                }
                .environment(theme)
            }
        }
    }

    /// Guests can't use documents: the allowance belongs to an account.
    private var guestGate: some View {
        VStack(spacing: 18) {
            HeaderIconTile(
                systemImage: "doc.richtext",
                gradient: [ThemeColors.current.primary.opacity(0.4), ThemeColors.current.tertiary.opacity(0.4)],
                borderColor: colors.glassBorder
            )
            .accessibilityHidden(true)
            Text(L("Documents translate letters, forms and pages up to 7,000 words."))
                .scaledFont(size: 17, weight: .medium)
                .foregroundStyle(colors.text)
                .multilineTextAlignment(.center)
            Text(L("Sign in to use documents — 3 a week, kept in your library."))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: 480)
    }

    private var library: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if isLoading {
                    HStack(spacing: 10) {
                        ProgressView().tint(colors.primary)
                        Text(L("Loading…"))
                            .scaledFont(size: 15)
                            .foregroundStyle(colors.textSecondary)
                    }
                    .frame(maxWidth: .infinity, minHeight: 120)
                } else if let errorText {
                    Text(errorText)
                        .scaledFont(size: 15, weight: .medium)
                        .foregroundStyle(colors.error)
                        .frame(maxWidth: .infinity, minHeight: 80)
                } else {
                    if let allowance {
                        allowanceCard(allowance)
                    }
                    if documents.isEmpty {
                        emptyState
                    } else {
                        ForEach(documents) { document in
                            row(document)
                        }
                        Text(L("Documents show which parts are verified and which are AI."))
                            .scaledFont(size: 12)
                            .foregroundStyle(colors.textMuted)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 16)
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .refreshable { await reload() }
    }

    private func allowanceCard(_ allowance: DocumentAllowance) -> some View {
        GlassCard(variant: .cyan, colors: colors) {
            HStack(spacing: 12) {
                Image(systemName: "doc.text")
                    .font(.title3)
                    .foregroundStyle(colors.primary)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(String(format: L("%d of %d documents left this week"), allowance.remaining, allowance.limit))
                        .scaledFont(size: 15, weight: .semibold)
                        .foregroundStyle(colors.text)
                    Text(String(format: L("Up to %d words each"), allowance.maxWords))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                }
                Spacer()
                if let resetAt = allowance.resetAt {
                    Text(Self.resetLabel(resetAt))
                        .scaledFont(size: 12, weight: .medium)
                        .foregroundStyle(colors.textMuted)
                }
            }
        }
    }

    private var emptyState: some View {
        GlassCard(variant: .purple, colors: colors) {
            VStack(spacing: 12) {
                Image(systemName: "doc.badge.plus")
                    .font(.system(size: 34))
                    .foregroundStyle(colors.primary)
                    .accessibilityHidden(true)
                Text(L("No documents yet"))
                    .scaledFont(size: 17, weight: .semibold)
                    .foregroundStyle(colors.text)
                Text(L("Add a letter, form or photo of a page. You check the text before anything is sent."))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
                    .multilineTextAlignment(.center)
                Button {
                    Haptics.light()
                    showNew = true
                } label: {
                    Text(L("Add a document"))
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(ThemeColors.current.onPrimary)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(colors.primary, in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
            }
            .padding(.vertical, 8)
        }
    }

    private func row(_ document: DocumentSummary) -> some View {
        Button {
            Haptics.light()
            Task {
                openRecord = try? await DocumentsService.shared.get(id: document.id)
            }
        } label: {
            GlassCard(padding: 14, colors: colors, isDark: true) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 8) {
                        Image(systemName: "doc.text")
                            .font(.subheadline)
                            .foregroundStyle(colors.primary)
                            .accessibilityHidden(true)
                        Text(document.title)
                            .scaledFont(size: 17, weight: .semibold)
                            .foregroundStyle(colors.text)
                            .lineLimit(1)
                        Spacer()
                        if document.sectionsDone < document.sectionCount {
                            Text(L("Translate"))
                                .scaledFont(size: 12, weight: .semibold)
                                .foregroundStyle(ThemeColors.current.onPrimary)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(colors.primary, in: Capsule())
                        }
                    }
                    HStack(spacing: 8) {
                        Text("\(document.sourceLang == "zomi" ? "Zomi" : "English") → \(document.targetLang == "zomi" ? "Zomi" : "English")")
                            .scaledFont(size: 13)
                            .foregroundStyle(colors.textSecondary)
                        Text("·")
                            .foregroundStyle(colors.textMuted)
                        Text(String(format: L("%d words"), document.wordCount))
                            .scaledFont(size: 13)
                            .foregroundStyle(colors.textSecondary)
                        Spacer()
                        if document.sectionCount > 0 {
                            Text(String(format: L("%d of %d parts done"), document.sectionsDone, document.sectionCount))
                                .scaledFont(size: 12, weight: .medium)
                                .foregroundStyle(colors.textMuted)
                                .monospacedDigit()
                        }
                    }
                    if document.sectionCount > 0 {
                        ProgressView(value: Double(document.sectionsDone), total: Double(document.sectionCount))
                            .tint(ThemeColors.current.success)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel("\(document.title), \(document.wordCount) words")
    }

    // MARK: - Helpers

    private func reload() async {
        guard auth.isSignedIn else {
            isLoading = false
            return
        }
        errorText = nil
        do {
            let result = try await DocumentsService.shared.list()
            documents = result.documents
            allowance = result.allowance
        } catch {
            errorText = L("That didn't work. Please try again.")
        }
        isLoading = false
    }

    private static func resetLabel(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = DateFormatter.dateFormat(fromTemplate: "EEE d MMM", options: 0, locale: .current) ?? "d MMM"
        return formatter.string(from: date)
    }
}

// MARK: - New document flow

/// One sheet: choose paste, file or photos, check the extracted text, then
/// send it. A document longer than the word limit is offered as parts.
struct NewDocumentSheet: View {
    enum SourceTab: String, CaseIterable, Identifiable {
        case paste, file, photo
        var id: String { rawValue }

        var label: String {
            switch self {
            case .paste: "Type or paste"
            case .file: "PDF or file"
            case .photo: "Photo of a page"
            }
        }

        var symbol: String {
            switch self {
            case .paste: "keyboard"
            case .file: "doc"
            case .photo: "camera.viewfinder"
            }
        }
    }

    let onCreated: ([DocumentSummary]) -> Void

    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss

    @State private var source: SourceTab = .paste
    @State private var pastedText = ""
    @State private var title = ""
    @State private var isZomiToEnglish = true
    @State private var isReading = false
    @State private var extractedText: String?
    @State private var isCreating = false
    @State private var errorText: String?
    @State private var showFileImporter = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var partsOffer: (words: Int, maxWords: Int, parts: [DocumentPartOffer])?

    private var colors: ThemeColors { theme.colors }
    private var canCreate: Bool {
        let text = extractedText ?? pastedText
        return !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !isCreating && !isReading
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: true, showOrbs: true)
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        directionPicker
                        sourceTabs
                        sourceInput
                        if isReading {
                            HStack(spacing: 10) {
                                ProgressView().tint(colors.primary)
                                Text(L("Reading…"))
                                    .scaledFont(size: 15)
                                    .foregroundStyle(colors.textSecondary)
                            }
                        }
                        preview
                        if let errorText {
                            Text(errorText)
                                .scaledFont(size: 14, weight: .medium)
                                .foregroundStyle(colors.error)
                        }
                        createButton
                        Text(L("You check the text before anything is sent. Nothing is translated until you tap Translate."))
                            .scaledFont(size: 12)
                            .foregroundStyle(colors.textMuted)
                    }
                    .padding(20)
                }
            }
            .navigationTitle(L("New document"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Close")) { dismiss() }
                }
            }
            .fileImporter(
                isPresented: $showFileImporter,
                allowedContentTypes: [.pdf, .plainText, .text],
                allowsMultipleSelection: false
            ) { result in
                handleFile(result)
            }
            .onChange(of: photoItems) { _, items in
                if !items.isEmpty {
                    handlePhotos(items)
                }
            }
            .alert(L("Translate in parts?"), isPresented: Binding(
                get: { partsOffer != nil },
                set: { if !$0 { partsOffer = nil } }
            )) {
                Button(String(format: L("Translate %d parts"), partsOffer?.parts.count ?? 0)) {
                    createParts()
                }
                Button(L("Cancel"), role: .cancel) { partsOffer = nil }
            } message: {
                Text(String(
                    format: L("This document is %d words — over the %d-word limit. It can go as %d parts, each with its own document in your library."),
                    partsOffer?.words ?? 0,
                    partsOffer?.maxWords ?? 0,
                    partsOffer?.parts.count ?? 0
                ))
            }
        }
        .presentationDetents([.large])
    }

    private var directionPicker: some View {
        HStack(spacing: 0) {
            directionPill("Zomi → English", selected: isZomiToEnglish) { isZomiToEnglish = true }
            directionPill("English → Zomi", selected: !isZomiToEnglish) { isZomiToEnglish = false }
        }
        .background(colors.surface, in: Capsule())
        .frame(maxWidth: .infinity)
    }

    private func directionPill(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.light()
            action()
        } label: {
            Text(title)
                .scaledFont(size: 15, weight: selected ? .semibold : .regular)
                .foregroundStyle(selected ? ThemeColors.current.onPrimary : colors.text)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(selected ? AnyShapeStyle(colors.primary) : AnyShapeStyle(.clear), in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private var sourceTabs: some View {
        HStack(spacing: 8) {
            ForEach(SourceTab.allCases) { tab in
                Button {
                    Haptics.light()
                    errorText = nil
                    switch tab {
                    case .paste: break
                    case .file: showFileImporter = true
                    case .photo: photoItems = []
                    }
                    if tab != .file { source = tab }
                } label: {
                    VStack(spacing: 6) {
                        Image(systemName: tab.symbol)
                            .font(.body)
                        Text(L(tab.label))
                            .scaledFont(size: 12, weight: .medium)
                            .multilineTextAlignment(.center)
                    }
                    .foregroundStyle(source == tab ? ThemeColors.current.onPrimary : colors.text)
                    .frame(maxWidth: .infinity, minHeight: 72)
                    .background(source == tab ? colors.primary.opacity(0.85) : colors.surface, in: .rect(cornerRadius: 14))
                    .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1) }
                }
                .buttonStyle(PressableButtonStyle())
            }
        }
    }

    @ViewBuilder
    private var sourceInput: some View {
        switch source {
        case .paste:
            VStack(alignment: .leading, spacing: 6) {
                TextField(L("Document title"), text: $title)
                    .scaledFont(size: 18)
                    .foregroundStyle(colors.text)
                    .padding(12)
                    .background(colors.surface, in: .rect(cornerRadius: 12))
                TextEditor(text: $pastedText)
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.text)
                    .scrollContentBackground(.hidden)
                    .frame(minHeight: 180)
                    .padding(8)
                    .background(colors.surface, in: .rect(cornerRadius: 12))
                Text(L("Up to 7,000 words"))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
            }
        case .file, .photo:
            VStack(spacing: 12) {
                Image(systemName: source == .file ? "doc" : "photo.on.rectangle.angled")
                    .font(.system(size: 30))
                    .foregroundStyle(colors.primary)
                    .accessibilityHidden(true)
                Text(L(source == .file
                    ? "A PDF or a text file. Its text is read for your check."
                    : "One or more photos of printed pages. Their text is read for your check."))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
                    .multilineTextAlignment(.center)
                if source == .photo {
                    PhotosPicker(
                        selection: $photoItems,
                        maxSelectionCount: 5,
                        matching: .images
                    ) {
                        Text(L("Choose photos"))
                            .scaledFont(size: 16, weight: .semibold)
                            .foregroundStyle(ThemeColors.current.onPrimary)
                            .frame(minWidth: 160, minHeight: 48)
                            .background(colors.primary, in: Capsule())
                    }
                    .buttonStyle(PressableButtonStyle())
                } else {
                    Button {
                        showFileImporter = true
                    } label: {
                        Text(L("Choose a file"))
                            .scaledFont(size: 16, weight: .semibold)
                            .foregroundStyle(ThemeColors.current.onPrimary)
                            .frame(minWidth: 160, minHeight: 48)
                            .background(colors.primary, in: Capsule())
                    }
                    .buttonStyle(PressableButtonStyle())
                }
                if isReading {
                    HStack(spacing: 10) {
                        ProgressView().tint(colors.primary)
                        Text(L("Reading…"))
                            .scaledFont(size: 15)
                            .foregroundStyle(colors.textSecondary)
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
        }
    }

    @ViewBuilder
    private var preview: some View {
        if source == .file || source == .photo, let extractedText {
            VStack(alignment: .leading, spacing: 8) {
                TextField(L("Document title"), text: $title)
                    .scaledFont(size: 18)
                    .foregroundStyle(colors.text)
                    .padding(12)
                    .background(colors.surface, in: .rect(cornerRadius: 12))
                Text(extractedText.prefix(1200) + (extractedText.count > 1200 ? "…" : ""))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
                    .lineSpacing(4)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(colors.surface, in: .rect(cornerRadius: 12))
                Text(String(format: L("%d words"), Self.wordCount(extractedText)))
                    .scaledFont(size: 12, weight: .medium)
                    .foregroundStyle(colors.textMuted)
            }
        }
    }

    private var createButton: some View {
        Button {
            Haptics.medium()
            Task { await create() }
        } label: {
            HStack(spacing: 8) {
                if isCreating {
                    ProgressView().tint(ThemeColors.current.onPrimary)
                }
                Text(L("Add to my library"))
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(ThemeColors.current.onPrimary)
            }
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(canCreate ? colors.primary : colors.surface, in: Capsule())
        }
        .buttonStyle(PressableButtonStyle())
        .disabled(!canCreate)
    }

    // MARK: - Reading sources

    private func handleFile(_ result: Result<[URL], Error>) {
        guard case .success(let urls) = result, let url = urls.first else { return }
        source = .file
        errorText = nil
        isReading = true
        Task {
            do {
                let granted = url.startAccessingSecurityScopedResource()
                defer { if granted { url.stopAccessingSecurityScopedResource() } }
                let data = try Data(contentsOf: url)
                if url.pathExtension.lowercased() == "pdf" {
                    let text = try await DocumentsService.shared.extract(
                        mimeType: "application/pdf",
                        base64: data.base64EncodedString()
                    )
                    setExtracted(text)
                } else if let text = String(data: data, encoding: .utf8) {
                    setExtracted(text)
                } else {
                    errorText = L("That file couldn't be read. Try a PDF or a text file.")
                }
            } catch let error as DocumentsService.DocumentsError {
                errorText = Self.errorMessage(error)
            } catch {
                errorText = L("That file couldn't be read. Try a PDF or a text file.")
            }
            isReading = false
        }
    }

    private func handlePhotos(_ items: [PhotosPickerItem]) {
        guard !items.isEmpty else { return }
        source = .photo
        errorText = nil
        isReading = true
        Task {
            var joined: [String] = []
            for item in items {
                guard let data = try? await item.loadTransferable(type: Data.self),
                      let image = UIImage(data: data) ?? data.heicImage,
                      let jpeg = image.resizedJPEG(maxDimension: 1600) else { continue }
                do {
                    joined.append(try await DocumentsService.shared.extract(
                        mimeType: "image/jpeg",
                        base64: jpeg.base64EncodedString()
                    ))
                } catch let error as DocumentsService.DocumentsError {
                    errorText = Self.errorMessage(error)
                } catch {
                    errorText = L("That didn't work. Please try again.")
                }
            }
            if !joined.isEmpty {
                setExtracted(joined.joined(separator: "\n\n"))
            } else if errorText == nil {
                errorText = L("No text was found. Move closer and try again.")
            }
            isReading = false
        }
    }

    private func setExtracted(_ text: String) {
        extractedText = text
        if title.isEmpty {
            let formatter = DateFormatter()
            formatter.dateFormat = DateFormatter.dateFormat(fromTemplate: "d MMM", options: 0, locale: .current) ?? "d MMM"
            title = "\(formatter.string(from: Date()))"
        }
    }

    // MARK: - Creating

    private var textToSend: String { (source == .file || source == .photo) ? (extractedText ?? "") : pastedText }

    private func create() async {
        guard !textToSend.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        isCreating = true
        errorText = nil
        do {
            let (id, _) = try await DocumentsService.shared.create(
                title: title.isEmpty ? defaultTitle : title,
                text: textToSend,
                source: isZomiToEnglish ? "zomi" : "english",
                target: isZomiToEnglish ? "english" : "zomi"
            )
            let record = try? await DocumentsService.shared.get(id: id)
            onCreated([record?.summary ?? DocumentSummary(
                id: id, title: title, sourceLang: isZomiToEnglish ? "zomi" : "english",
                targetLang: isZomiToEnglish ? "english" : "zomi", status: "created",
                sectionCount: 0, sectionsDone: 0, wordCount: 0, wordsTotal: 0,
                wordsVerified: 0, createdAt: Date(), updatedAt: Date()
            )])
        } catch let error as DocumentsService.DocumentsError where error.code == "too_long" {
            partsOffer = (
                error.words ?? 0,
                error.maxWords ?? 7000,
                error.parts ?? []
            )
        } catch let error as DocumentsService.DocumentsError {
            errorText = Self.errorMessage(error)
        } catch {
            errorText = L("That didn't work. Please try again.")
        }
        isCreating = false
    }

    /// A long document goes as several documents, each within the limit.
    private func createParts() {
        guard let offer = partsOffer else { return }
        let normalized = NewDocumentSheet.normalizeForParts(textToSend)
        let total = offer.parts.count
        isCreating = true
        Task {
            var created: [DocumentSummary] = []
            for part in offer.parts {
                let slice = String(normalized.dropFirst(part.start).prefix(part.end - part.start))
                let partTitle = total > 1 ? "\(title.isEmpty ? defaultTitle : title) — \(part.index + 1)/\(total)" : title
                do {
                    let (id, _) = try await DocumentsService.shared.create(
                        title: partTitle,
                        text: slice,
                        source: isZomiToEnglish ? "zomi" : "english",
                        target: isZomiToEnglish ? "english" : "zomi"
                    )
                    if let record = try? await DocumentsService.shared.get(id: id) {
                        created.append(record.summary)
                    }
                } catch {
                    errorText = L("Some parts couldn't be added. Check your library and try the rest again.")
                    break
                }
            }
            isCreating = false
            partsOffer = nil
            if !created.isEmpty {
                onCreated(created)
            }
        }
    }

    /// The offsets the server offers are into its normalized text; apply the
    /// same normalization here so the slices line up.
    private static func normalizeForParts(_ text: String) -> String {
        text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var defaultTitle: String {
        let formatter = DateFormatter()
        formatter.dateFormat = DateFormatter.dateFormat(fromTemplate: "d MMM", options: 0, locale: .current) ?? "d MMM"
        return formatter.string(from: Date())
    }

    private static func wordCount(_ text: String) -> Int {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? 0 : trimmed.split(whereSeparator: { $0.isWhitespace }).count
    }

    private static func errorMessage(_ error: DocumentsService.DocumentsError) -> String {
        switch error.code {
        case "limit_reached", "too_long":
            return L("This week's documents are used up. The count resets soon — check your allowance at the top of the library.")
        case "rate_limited":
            return L("You've tried a lot just now. Please wait a minute.")
        case "unauthorized":
            return L("Sign in to use documents.")
        case "file_too_large", "photo_too_large", "audio_too_large", "text_too_long":
            return L("That file is too large.")
        case "no_text", "unsupported_file":
            return L("No text was found in it. Try a PDF, a text file or a clearer photo.")
        case "invalid_text":
            return error.message ?? L("This text repeats the same letters over and over.")
        default:
            return L("That didn't work. Please try again.")
        }
    }
}
