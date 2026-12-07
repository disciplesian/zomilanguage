import SwiftUI

/// The support inbox: every contact message, with replies, status changes and
/// the device details that came with bug reports. A reply goes to the sender's
/// My messages and their email.
struct AdminFeedbackSection: View {
    @Environment(ThemeManager.self) private var theme

    @State private var rows: [AdminService.FeedbackRow] = []
    @State private var loading = true
    @State private var errorText: String?
    @State private var busy: Set<String> = []
    @State private var expanded: Set<String> = []
    @State private var replying: AdminService.FeedbackRow?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        AdminSectionScroll(reload: { await load() }) { list }
            .task { await load() }
            .sheet(item: $replying) { row in
                ReplySheet(row: row) { text in
                    await sendReply(row, text)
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
            Image(systemName: "envelope")
                .font(.system(size: 32))
                .foregroundStyle(colors.textMuted)
            Text(L("The inbox is empty. Messages from Contact us show up here."))
                .scaledFont(size: 14)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 60)
    }

    private func card(_ row: AdminService.FeedbackRow) -> some View {
        let isOpen = expanded.contains(row.id)
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                Haptics.light()
                if isOpen { expanded.remove(row.id) } else { expanded.insert(row.id) }
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 8) {
                        AdminStatusChip(status: row.status, colors: colors)
                        if row.emailed == false {
                            Text(L("Email pending"))
                                .scaledFont(size: 11, weight: .semibold)
                                .foregroundStyle(colors.accent)
                        }
                        Spacer()
                        Image(systemName: isOpen ? "chevron.up" : "chevron.down")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(colors.textMuted)
                    }
                    Text(row.title)
                        .scaledFont(size: 15, weight: .semibold)
                        .foregroundStyle(colors.text)
                        .multilineTextAlignment(.leading)
                    if !isOpen {
                        Text(row.content)
                            .scaledFont(size: 13)
                            .foregroundStyle(colors.textSecondary)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                    }
                    Text([row.name, row.email].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                         + (row.createdAt.isEmpty ? "" : (row.name == nil && row.email == nil ? "" : " · "))
                         + adminDateString(row.createdAt))
                        .scaledFont(size: 12)
                        .foregroundStyle(colors.textMuted)
                }
            }
            .buttonStyle(.plain)

            if isOpen {
                Text(row.content)
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.text)
                    .textSelection(.enabled)
                if let note = row.staffNote, !note.isEmpty {
                    Text(L("Staff note: \(note)"))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textMuted)
                }
                if let reply = row.reply, !reply.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L("Your reply"))
                            .scaledFont(size: 12, weight: .semibold)
                            .foregroundStyle(colors.primary)
                        Text(reply)
                            .scaledFont(size: 14)
                            .foregroundStyle(colors.text)
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(colors.primary.opacity(0.07), in: .rect(cornerRadius: 10))
                }
                if row.appVersion != nil || row.deviceInfo != nil {
                    Text([row.appVersion, row.deviceInfo].compactMap { $0 }.joined(separator: " · "))
                        .scaledFont(size: 12)
                        .foregroundStyle(colors.textMuted)
                }
                HStack(spacing: 8) {
                    Button {
                        Haptics.light()
                        replying = row
                    } label: {
                        Label(L("Reply"), systemImage: "arrowshape.turn.up.left")
                            .scaledFont(size: 14, weight: .semibold)
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .background(colors.primary.opacity(0.14), in: Capsule())
                    }
                    .buttonStyle(PressableButtonStyle())
                    .disabled(busy.contains(row.id))

                    if row.status != "in_progress" && row.status != "resolved" && row.status != "closed" {
                        Button {
                            Haptics.light()
                            busy.insert(row.id)
                            Task { await update(row, status: "in_progress", note: nil) }
                        } label: {
                            Label(L("Working on it"), systemImage: "clock")
                                .scaledFont(size: 14, weight: .semibold)
                                .frame(maxWidth: .infinity, minHeight: 40)
                                .background(colors.glassBorder.opacity(0.6), in: Capsule())
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(busy.contains(row.id))
                    }

                    if row.status != "closed" {
                        Button {
                            Haptics.light()
                            busy.insert(row.id)
                            Task { await update(row, status: "closed", note: nil) }
                        } label: {
                            Label(L("Mark done"), systemImage: "checkmark")
                                .scaledFont(size: 14, weight: .semibold)
                                .foregroundStyle(colors.success)
                                .frame(maxWidth: .infinity, minHeight: 40)
                                .background(colors.success.opacity(0.14), in: Capsule())
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(busy.contains(row.id))
                    }
                }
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
            rows = data.feedback ?? []
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func sendReply(_ row: AdminService.FeedbackRow, _ reply: String) async {
        defer { Task { @MainActor in busy.remove(row.id) } }
        do {
            try await AdminService.replyFeedback(id: row.id, reply: reply)
            await MainActor.run {
                Haptics.success()
                rows = rows.map { item in
                    guard item.id == row.id else { return item }
                    return AdminService.FeedbackRow(
                        id: item.id, type: item.type, title: item.title, content: item.content,
                        status: "resolved", staffNote: item.staffNote, appVersion: item.appVersion,
                        deviceInfo: item.deviceInfo, email: item.email, name: item.name,
                        createdAt: item.createdAt, reply: reply, repliedAt: item.repliedAt, emailed: item.emailed)
                }
            }
        } catch {
            Haptics.error()
            errorText = error.localizedDescription
        }
    }

    private func update(_ row: AdminService.FeedbackRow, status: String, note: String?) async {
        defer { Task { @MainActor in busy.remove(row.id) } }
        do {
            try await AdminService.updateFeedback(id: row.id, status: status, note: note)
            await MainActor.run {
                Haptics.success()
                rows = rows.map { item in
                    guard item.id == row.id else { return item }
                    return AdminService.FeedbackRow(
                        id: item.id, type: item.type, title: item.title, content: item.content,
                        status: status, staffNote: item.staffNote, appVersion: item.appVersion,
                        deviceInfo: item.deviceInfo, email: item.email, name: item.name,
                        createdAt: item.createdAt, reply: item.reply, repliedAt: item.repliedAt, emailed: item.emailed)
                }
            }
        } catch {
            Haptics.error()
            errorText = error.localizedDescription
        }
    }
}

/// Write a reply. The server saves it, shows it under the sender's My
/// messages and emails it.
private struct ReplySheet: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss

    let row: AdminService.FeedbackRow
    let onSend: (String) async -> Void

    @State private var reply = ""
    @State private var sending = false
    @FocusState private var focused: Bool

    private var colors: ThemeColors { theme.colors }
    private var canSend: Bool { reply.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 && !sending }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: colors.isDark)
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(row.title)
                                .scaledFont(size: 16, weight: .semibold)
                                .foregroundStyle(colors.text)
                            Text(row.content)
                                .scaledFont(size: 14)
                                .foregroundStyle(colors.textSecondary)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(colors.card, in: .rect(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1))

                        Text(L("Your reply"))
                            .scaledFont(size: 13, weight: .semibold)
                            .foregroundStyle(colors.textMuted)
                        TextEditor(text: $reply)
                            .focused($focused)
                            .scaledFont(size: 15)
                            .foregroundStyle(colors.text)
                            .scrollContentBackground(.hidden)
                            .frame(minHeight: 130)
                            .padding(10)
                            .background(colors.card, in: .rect(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1))
                        Text(L("The sender sees this under My messages and gets it by email."))
                            .scaledFont(size: 12)
                            .foregroundStyle(colors.textMuted)
                    }
                    .padding(16)
                    .frame(maxWidth: 680)
                    .frame(maxWidth: .infinity)
                }
            }
            .navigationTitle(L("Reply"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button(L("Send")) {
                            sending = true
                            Task {
                                await onSend(reply.trimmingCharacters(in: .whitespacesAndNewlines))
                                dismiss()
                            }
                        }
                        .disabled(!canSend)
                    }
                }
            }
            .onAppear { focused = true }
        }
    }
}
