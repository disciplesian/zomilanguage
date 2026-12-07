import SwiftUI

/// Reports: translations people flagged as wrong. Fixing one saves the
/// corrected translation for everyone; dismissing just closes it.
struct AdminReportsSection: View {
    @Environment(ThemeManager.self) private var theme

    @State private var rows: [AdminService.ReportRow] = []
    @State private var loading = true
    @State private var errorText: String?
    @State private var busy: Set<String> = []
    @State private var fixing: AdminService.ReportRow?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        AdminSectionScroll(reload: { await load() }) { list }
            .task { await load() }
            .sheet(item: $fixing) { row in
                FixReportSheet(row: row) { translation in
                    await fix(row, translation: translation)
                }
            }
    }

    @ViewBuilder
    private var list: some View {
        if loading {
            ProgressView().tint(colors.primary).frame(maxWidth: .infinity).padding(.top, 60)
        } else if let errorText, rows.isEmpty {
            VStack(spacing: 10) {
                Text(errorText).scaledFont(size: 14).foregroundStyle(colors.textSecondary).multilineTextAlignment(.center)
                Button(L("Try again")) { Task { await load() } }
                    .scaledFont(size: 15, weight: .semibold)
                    .foregroundStyle(colors.primary)
            }
            .padding(.top, 60)
        } else if rows.isEmpty {
            empty
        } else {
            VStack(spacing: 12) {
                ForEach(rows) { row in
                    card(row)
                }
            }
        }
    }

    private var empty: some View {
        VStack(spacing: 12) {
            Image(systemName: "flag")
                .font(.system(size: 32))
                .foregroundStyle(colors.textMuted)
            Text(L("No reports waiting. Flagged translations show up here."))
                .scaledFont(size: 14)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 60)
    }

    private func card(_ row: AdminService.ReportRow) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 6) {
                Text(row.sourceText)
                    .scaledFont(size: 14)
                    .foregroundStyle(colors.textSecondary)
                    .textSelection(.enabled)
                Text(row.translatedText)
                    .scaledFont(size: 17, weight: .medium)
                    .foregroundStyle(colors.text)
                    .textSelection(.enabled)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(colors.glassBorder.opacity(0.35), in: .rect(cornerRadius: 12))

            if !row.reason.isEmpty {
                Text(row.reason)
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textMuted)
            }
            HStack(spacing: 8) {
                Text("\(row.sourceLang) → \(row.targetLang)")
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
                Spacer()
                Text(adminDateString(row.createdAt))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
            }
            HStack(spacing: 8) {
                Button {
                    Haptics.light()
                    fixing = row
                } label: {
                    Label(L("Fix"), systemImage: "pencil")
                        .scaledFont(size: 14, weight: .semibold)
                        .foregroundStyle(colors.onPrimary)
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background(colors.primary, in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(busy.contains(row.id))

                Button {
                    Haptics.warning()
                    busy.insert(row.id)
                    Task { await resolve(row, status: "dismissed", translation: row.translatedText) }
                } label: {
                    Label(L("Dismiss"), systemImage: "xmark")
                        .scaledFont(size: 14, weight: .semibold)
                        .foregroundStyle(colors.textMuted)
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background(colors.glassBorder.opacity(0.6), in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(busy.contains(row.id))
            }
        }
        .padding(16)
        .background(colors.card, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(colors.glassBorder, lineWidth: 1))
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let data = try await AdminService.moderation()
            rows = data.reports ?? []
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func fix(_ row: AdminService.ReportRow, translation: String) async {
        await resolve(row, status: "fixed", translation: translation)
    }

    private func resolve(_ row: AdminService.ReportRow, status: String, translation: String) async {
        defer { Task { @MainActor in busy.remove(row.id) } }
        do {
            try await AdminService.resolveReport(
                id: row.id, status: status,
                sourceText: row.sourceText, translation: translation,
                sourceLang: row.sourceLang, targetLang: row.targetLang)
            await MainActor.run {
                if status == "fixed" { Haptics.success() }
                rows.removeAll { $0.id == row.id }
            }
        } catch {
            Haptics.error()
            errorText = error.localizedDescription
        }
    }
}

/// Confirm the corrected wording before it goes out to every app.
private struct FixReportSheet: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss

    let row: AdminService.ReportRow
    let onFix: (String) async -> Void

    @State private var translation: String
    @State private var saving = false

    private var colors: ThemeColors { theme.colors }

    init(row: AdminService.ReportRow, onFix: @escaping (String) async -> Void) {
        self.row = row
        self.onFix = onFix
        _translation = State(initialValue: row.translatedText)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: colors.isDark)
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Text(L("Original"))
                            .scaledFont(size: 13, weight: .semibold)
                            .foregroundStyle(colors.textMuted)
                        Text(row.sourceText)
                            .scaledFont(size: 15)
                            .foregroundStyle(colors.textSecondary)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(colors.card, in: .rect(cornerRadius: 12))
                        Text(L("Corrected translation"))
                            .scaledFont(size: 13, weight: .semibold)
                            .foregroundStyle(colors.textMuted)
                        TextEditor(text: $translation)
                            .scaledFont(size: 17, weight: .medium)
                            .foregroundStyle(colors.text)
                            .scrollContentBackground(.hidden)
                            .frame(minHeight: 110)
                            .padding(10)
                            .background(colors.card, in: .rect(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1))
                        Text(L("This wording is saved as a verified correction on every app within a minute."))
                            .scaledFont(size: 12)
                            .foregroundStyle(colors.textMuted)
                    }
                    .padding(16)
                    .frame(maxWidth: 680)
                    .frame(maxWidth: .infinity)
                }
            }
            .navigationTitle(L("Fix translation"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button(L("Save fix")) {
                            saving = true
                            Task {
                                await onFix(translation.trimmingCharacters(in: .whitespacesAndNewlines))
                                dismiss()
                            }
                        }
                        .disabled(translation.trimmingCharacters(in: .whitespacesAndNewlines).count < 1)
                    }
                }
            }
        }
    }
}
