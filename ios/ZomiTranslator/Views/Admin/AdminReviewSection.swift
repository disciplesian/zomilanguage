import SwiftUI

/// Review queue: community word suggestions. Approve as sent, edit before
/// approving, or reject. An approval becomes a verified correction at once.
struct AdminReviewSection: View {
    @Environment(ThemeManager.self) private var theme

    @State private var suggestions: [AdminService.SuggestionRow] = []
    @State private var loading = true
    @State private var errorText: String?
    @State private var busy: Set<String> = []
    @State private var editing: AdminService.SuggestionRow?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        AdminSectionScroll(reload: { await load() }) { list }
            .task { await load() }
            .sheet(item: $editing) { row in
                EditSuggestionSheet(row: row) { fixedZomi, fixedEnglish, fixedNote in
                    await decide(row, decision: "approved", zomi: fixedZomi, english: fixedEnglish, note: fixedNote)
                }
            }
    }

    @ViewBuilder
    private var list: some View {
        if loading {
            ProgressView().tint(colors.primary).frame(maxWidth: .infinity).padding(.top, 60)
        } else if let errorText, suggestions.isEmpty {
            VStack(spacing: 10) {
                Text(errorText).scaledFont(size: 14).foregroundStyle(colors.textSecondary).multilineTextAlignment(.center)
                Button(L("Try again")) { Task { await load() } }
                    .scaledFont(size: 15, weight: .semibold)
                    .foregroundStyle(colors.primary)
            }
            .padding(.top, 60)
        } else if suggestions.isEmpty {
            empty
        } else {
            VStack(spacing: 12) {
                ForEach(suggestions) { row in
                    card(row)
                }
            }
        }
    }

    private var empty: some View {
        VStack(spacing: 12) {
            Image(systemName: "text.badge.checkmark")
                .font(.system(size: 32))
                .foregroundStyle(colors.textMuted)
            Text(L("No suggestions waiting. When someone suggests a word, it shows up here."))
                .scaledFont(size: 14)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 60)
    }

    private func card(_ row: AdminService.SuggestionRow) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(row.zomi)
                .scaledFont(size: 17, weight: .semibold)
                .foregroundStyle(colors.text)
                .textSelection(.enabled)
            Text(row.english)
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .textSelection(.enabled)
            if let example = row.example, !example.isEmpty {
                Text(example)
                    .scaledFont(size: 13)
                    .italic()
                    .foregroundStyle(colors.textMuted)
            }
            HStack(spacing: 8) {
                Text(row.by)
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
                    .lineLimit(1)
                Spacer()
                Text(adminDateString(row.createdAt))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
            }
            HStack(spacing: 8) {
                Button {
                    Haptics.light()
                    busy.insert(row.id)
                    Task { await decide(row, decision: "approved", zomi: nil, english: nil, note: nil) }
                } label: {
                    Text(L("Approve"))
                        .scaledFont(size: 14, weight: .semibold)
                        .foregroundStyle(colors.onPrimary)
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background(colors.success, in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(busy.contains(row.id))

                Button {
                    Haptics.light()
                    editing = row
                } label: {
                    Text(L("Edit"))
                        .scaledFont(size: 14, weight: .semibold)
                        .foregroundStyle(colors.text)
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background(colors.glassBorder.opacity(0.6), in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(busy.contains(row.id))

                Button {
                    Haptics.warning()
                    busy.insert(row.id)
                    Task { await decide(row, decision: "rejected", zomi: nil, english: nil, note: nil) }
                } label: {
                    Text(L("Reject"))
                        .scaledFont(size: 14, weight: .semibold)
                        .foregroundStyle(colors.error)
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background(colors.error.opacity(0.14), in: Capsule())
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
            suggestions = data.suggestions ?? []
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func decide(_ row: AdminService.SuggestionRow, decision: String, zomi: String?, english: String?, note: String?) async {
        defer { Task { @MainActor in busy.remove(row.id) } }
        do {
            try await AdminService.decideSuggestion(id: row.id, decision: decision, zomi: zomi, english: english, note: note)
            await MainActor.run {
                suggestions.removeAll { $0.id == row.id }
                if decision == "approved" { Haptics.success() }
            }
        } catch {
            Haptics.error()
            errorText = error.localizedDescription
        }
    }
}

/// Edit before approving: fix the Zomi or English wording, with an optional note.
private struct EditSuggestionSheet: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss

    let row: AdminService.SuggestionRow
    let onDecide: (String, String, String) async -> Void

    @State private var zomi: String
    @State private var english: String
    @State private var note = ""
    @State private var saving = false

    private var colors: ThemeColors { theme.colors }

    init(row: AdminService.SuggestionRow, onDecide: @escaping (String, String, String) async -> Void) {
        self.row = row
        self.onDecide = onDecide
        _zomi = State(initialValue: row.zomi)
        _english = State(initialValue: row.english)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: colors.isDark)
                Form {
                    Section(L("Zomi")) {
                        TextField(L("Zomi word or phrase"), text: $zomi)
                    }
                    Section(L("English")) {
                        TextField(L("English meaning"), text: $english)
                    }
                    Section(L("Note (optional)")) {
                        TextField(L("Anything the editors should know"), text: $note)
                    }
                }
                .scrollContentBackground(.hidden)
            }
            .navigationTitle(L("Edit suggestion"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button(L("Approve")) {
                            saving = true
                            Task {
                                await onDecide(zomi.trimmingCharacters(in: .whitespaces), english.trimmingCharacters(in: .whitespaces), note.trimmingCharacters(in: .whitespaces))
                                dismiss()
                            }
                        }
                        .disabled(zomi.trimmingCharacters(in: .whitespaces).count < 1 || english.trimmingCharacters(in: .whitespaces).count < 1)
                    }
                }
            }
        }
    }
}
