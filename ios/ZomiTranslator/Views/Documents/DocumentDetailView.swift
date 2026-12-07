import SwiftUI

/// One document: its sections side by side, translate with live progress,
/// export, rename and delete.
struct DocumentDetailView: View {
    @State var record: DocumentRecord
    let onChanged: () -> Void

    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss

    @State private var isTranslating = false
    @State private var progressLine = ""
    @State private var errorText: String?
    @State private var exportJob: ExportJob?
    @State private var showRename = false
    @State private var renameText = ""
    @State private var showDeleteConfirm = false
    @State private var translateTask: Task<Void, Never>?

    private var colors: ThemeColors { theme.colors }
    private var document: DocumentSummary { record.summary }

    private var verifiedShare: Int? {
        guard document.wordsTotal > 0 else { return nil }
        return Int((Double(document.wordsVerified) / Double(document.wordsTotal) * 100).rounded())
    }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true, showOrbs: true)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    headerStats
                    actionRow
                    if let errorText {
                        Text(errorText)
                            .scaledFont(size: 14, weight: .medium)
                            .foregroundStyle(colors.error)
                    }
                    if record.sections.isEmpty {
                        Text(L("This document has no text."))
                            .scaledFont(size: 15)
                            .foregroundStyle(colors.textSecondary)
                    } else {
                        sectionsList
                    }
                }
                .padding(20)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .navigationTitle(document.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button(L("Rename"), systemImage: "pencil") {
                        renameText = document.title
                        showRename = true
                    }
                    Button(L("Export"), systemImage: "doc.richtext") {
                        exportDocument()
                    }
                    Divider()
                    Button(L("Delete"), systemImage: "trash", role: .destructive) {
                        showDeleteConfirm = true
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
                .accessibilityLabel(L("More"))
            }
        }
        .alert(L("Rename"), isPresented: $showRename) {
            TextField(L("Document title"), text: $renameText)
            Button(L("Rename")) { Task { await rename() } }
            Button(L("Cancel"), role: .cancel) {}
        }
        .confirmationDialog(L("Delete this document?"), isPresented: $showDeleteConfirm, titleVisibility: .visible) {
            Button(L("Delete"), role: .destructive) { Task { await delete() } }
            Button(L("Cancel"), role: .cancel) {}
        } message: {
            Text(L("The document and its translation are removed from your library on every device."))
        }
        .sheet(item: Binding(
            get: { exportJob.map { ExportJobItem(job: $0) } },
            set: { exportJob = $0?.job }
        )) { item in
            ExportSheet(job: item.job)
        }
        .onDisappear { translateTask?.cancel() }
    }

    // MARK: - Sections

    private var headerStats: some View {
        GlassCard(variant: .cyan, colors: colors) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Text("\(document.sourceLang == "zomi" ? "Zomi" : "English") → \(document.targetLang == "zomi" ? "Zomi" : "English")")
                        .scaledFont(size: 15, weight: .semibold)
                        .foregroundStyle(colors.text)
                    Spacer()
                    Text(String(format: L("%d words"), document.wordCount))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                }
                HStack(spacing: 8) {
                    ProgressView(value: Double(document.sectionsDone), total: Double(max(document.sectionCount, 1)))
                        .tint(ThemeColors.current.success)
                        .accessibilityHidden(true)
                    Text(String(format: L("%d of %d parts done"), document.sectionsDone, document.sectionCount))
                        .scaledFont(size: 13, weight: .medium)
                        .foregroundStyle(colors.textSecondary)
                        .monospacedDigit()
                }
                if let verifiedShare, document.sectionsDone > 0 {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.seal")
                            .foregroundStyle(ThemeColors.current.success)
                            .accessibilityHidden(true)
                        Text(String(format: L("%d%% of this document is verified"), verifiedShare))
                            .scaledFont(size: 13, weight: .medium)
                            .foregroundStyle(colors.textSecondary)
                    }
                }
            }
        }
    }

    private var actionRow: some View {
        HStack(spacing: 12) {
            Button {
                Haptics.medium()
                startTranslating()
            } label: {
                HStack(spacing: 8) {
                    if isTranslating {
                        ProgressView().tint(ThemeColors.current.onPrimary)
                    }
                    Text(isTranslating ? progressLine : (document.sectionsDone == 0 ? L("Translate") : L("Translate the rest")))
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(ThemeColors.current.onPrimary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                }
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(canTranslate ? colors.primary : colors.surface, in: Capsule())
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(!canTranslate)

            if isTranslating {
                Button {
                    Haptics.warning()
                    translateTask?.cancel()
                    isTranslating = false
                } label: {
                    Text(L("Cancel"))
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(colors.text)
                        .frame(minWidth: 100, minHeight: 48)
                        .background(colors.surface, in: Capsule())
                        .overlay { Capsule().strokeBorder(colors.glassBorder, lineWidth: 1) }
                }
                .buttonStyle(PressableButtonStyle())
            } else {
                Button {
                    Haptics.light()
                    exportDocument()
                } label: {
                    Image(systemName: "square.and.arrow.up")
                        .font(.body)
                        .foregroundStyle(colors.text)
                        .frame(width: 48, height: 48)
                        .background(colors.surface, in: Capsule())
                        .overlay { Capsule().strokeBorder(colors.glassBorder, lineWidth: 1) }
                }
                .buttonStyle(PressableButtonStyle())
                .accessibilityLabel(L("Export"))
            }
        }
    }

    private var canTranslate: Bool {
        !isTranslating && record.sections.contains { $0.translation == nil }
    }

    private var sectionsList: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(record.sections) { section in
                VStack(alignment: .leading, spacing: 8) {
                    Text(section.text)
                        .scaledFont(size: 15)
                        .foregroundStyle(colors.textSecondary)
                        .lineSpacing(4)
                    if let translation = section.translation {
                        Divider().overlay(colors.glassBorder)
                        HStack(alignment: .top, spacing: 8) {
                            Text(translation)
                                .scaledFont(size: 17, weight: .medium)
                                .foregroundStyle(colors.text)
                                .lineSpacing(4)
                                .textSelection(.enabled)
                            if let sourceKind = section.source {
                                SourceBadge(source: sourceKind)
                            }
                        }
                    } else if isTranslating {
                        HStack(spacing: 8) {
                            TypingDotsIndicator(color: colors.accent, dotSize: 6)
                            Text(L("Translating…"))
                                .scaledFont(size: 13)
                                .foregroundStyle(colors.textMuted)
                        }
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(colors.glass, in: .rect(cornerRadius: 16))
                .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(colors.glassBorder, lineWidth: 1) }
            }
        }
    }

    // MARK: - Actions

    private func startTranslating() {
        errorText = nil
        isTranslating = true
        translateTask = Task {
            let total = record.sections.count
            while !Task.isCancelled {
                let next = record.sections.first { $0.translation == nil }?.index
                guard let next else { break }
                progressLine = String(format: L("Part %d of %d"), next + 1, total)
                do {
                    let result = try await DocumentsService.shared.translateSection(id: document.id, index: next)
                    if let at = record.sections.firstIndex(where: { $0.index == result.index }) {
                        record.sections[at].translation = result.translation
                        record.sections[at].source = result.source
                    }
                    if let done = result.sectionsDone { record.summary.sectionsDone = done }
                    if let wordsTotal = result.wordsTotal { record.summary.wordsTotal = wordsTotal }
                    if let wordsVerified = result.wordsVerified { record.summary.wordsVerified = wordsVerified }
                } catch let error as DocumentsService.DocumentsError where error.code == "already_done" {
                    break
                } catch {
                    if Task.isCancelled { break }
                    errorText = L("Some parts couldn't be translated. Tap Translate to try them again.")
                    break
                }
            }
            if !Task.isCancelled {
                isTranslating = false
                onChanged()
            }
        }
    }

    private func rename() async {
        let title = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty else { return }
        do {
            try await DocumentsService.shared.rename(id: document.id, title: title)
            record.summary.title = title
            onChanged()
        } catch {
            errorText = L("That didn't work. Please try again.")
        }
    }

    private func delete() async {
        do {
            try await DocumentsService.shared.delete(id: document.id)
            onChanged()
            dismiss()
        } catch {
            errorText = L("That didn't work. Please try again.")
        }
    }

    private func exportDocument() {
        let rows = record.sections
            .filter { $0.translation != nil }
            .map { section in
                ExportRow(
                    front: section.text,
                    back: section.translation ?? "",
                    from: document.sourceLang,
                    to: document.targetLang,
                    source: ExportRowSource(section.source),
                    at: document.updatedAt ?? document.createdAt
                )
            }
        guard !rows.isEmpty else {
            errorText = L("Translate the document first, then export it.")
            return
        }
        exportJob = ExportJob(kind: .history, title: document.title, rows: rows)
    }
}
