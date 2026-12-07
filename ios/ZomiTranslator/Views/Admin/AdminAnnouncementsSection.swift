import SwiftUI

/// Announcements: short banner messages shown in the apps. Drafts save with a
/// platform (all, iOS, Android, web) and can be deleted here.
struct AdminAnnouncementsSection: View {
    @Environment(ThemeManager.self) private var theme

    @State private var rows: [AdminService.Announcement] = []
    @State private var loading = true
    @State private var errorText: String?
    @State private var busy: Set<String> = []
    @State private var showComposer = false

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        AdminSectionScroll(reload: { await load() }) { list }
            .task { await load() }
            .safeAreaInset(edge: .bottom) {
                Button {
                    Haptics.light()
                    showComposer = true
                } label: {
                    Label(L("New announcement"), systemImage: "plus")
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(colors.onPrimary)
                        .frame(maxWidth: 680, minHeight: 48)
                        .background(colors.primary, in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
                .padding(.horizontal, 16)
                .padding(.bottom, 8)
            }
            .sheet(isPresented: $showComposer) {
                AnnouncementComposer { announcement in
                    await save(announcement)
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
            Image(systemName: "megaphone")
                .font(.system(size: 32))
                .foregroundStyle(colors.textMuted)
            Text(L("No announcements yet. One you save shows in the apps you pick."))
                .scaledFont(size: 14)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 60)
    }

    private func card(_ row: AdminService.Announcement) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(platformLabel(row.platform))
                    .scaledFont(size: 12, weight: .semibold)
                    .foregroundStyle(colors.accent)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(colors.accent.opacity(0.12), in: Capsule())
                Spacer()
                Text(adminDateString(row.startsAt))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
            }
            Text(row.title)
                .scaledFont(size: 15, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(row.body)
                .scaledFont(size: 14)
                .foregroundStyle(colors.textSecondary)
            Button(role: .destructive) {
                Haptics.warning()
                busy.insert(row.id)
                Task { await delete(row) }
            } label: {
                Label(L("Delete"), systemImage: "trash")
                    .scaledFont(size: 13, weight: .semibold)
                    .foregroundStyle(colors.error)
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(busy.contains(row.id))
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(colors.card, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(colors.glassBorder, lineWidth: 1))
    }

    private func platformLabel(_ platform: String) -> String {
        switch platform {
        case "ios": return "iPhone"
        case "android": return "Android"
        case "web": return "Website"
        default: return L("All apps")
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            rows = try await AdminService.announcements()
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func save(_ announcement: AdminService.Announcement) async {
        do {
            try await AdminService.saveAnnouncement(announcement)
            Haptics.success()
            await load()
        } catch {
            Haptics.error()
            errorText = error.localizedDescription
        }
    }

    private func delete(_ row: AdminService.Announcement) async {
        defer { Task { @MainActor in busy.remove(row.id) } }
        do {
            try await AdminService.deleteAnnouncement(id: row.id)
            await MainActor.run { rows.removeAll { $0.id == row.id } }
        } catch {
            Haptics.error()
            errorText = error.localizedDescription
        }
    }
}

/// Write an announcement: title, message and which apps it shows in.
private struct AnnouncementComposer: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss

    let onSave: (AdminService.Announcement) async -> Void

    @State private var title = ""
    @State private var bodyText = ""
    @State private var platform = "all"
    @State private var saving = false

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: colors.isDark)
                Form {
                    Section(L("Title")) {
                        TextField(L("What people see first"), text: $title)
                    }
                    Section(L("Message")) {
                        TextField(L("What it says"), text: $bodyText, axis: .vertical)
                            .lineLimit(3...6)
                    }
                    Section(L("Show in")) {
                        Picker(L("Show in"), selection: $platform) {
                            Text(L("All apps")).tag("all")
                            Text("iPhone").tag("ios")
                            Text("Android").tag("android")
                            Text(L("Website")).tag("web")
                        }
                        .pickerStyle(.segmented)
                    }
                }
                .scrollContentBackground(.hidden)
            }
            .navigationTitle(L("New announcement"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button(L("Save")) {
                            saving = true
                            Task {
                                await onSave(AdminService.Announcement(
                                    id: UUID().uuidString.lowercased(),
                                    title: title.trimmingCharacters(in: .whitespaces),
                                    body: bodyText.trimmingCharacters(in: .whitespaces),
                                    platform: platform, startsAt: nil, endsAt: nil))
                                dismiss()
                            }
                        }
                        .disabled(title.trimmingCharacters(in: .whitespaces).count < 2 || bodyText.trimmingCharacters(in: .whitespaces).count < 2)
                    }
                }
            }
        }
    }
}
