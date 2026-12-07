import SwiftUI

/// The person's own contact messages, reports and suggestions, with the
/// team's replies. Same list as My messages on Android, Expo and the web.
struct MyMessagesView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(AuthManager.self) private var auth

    @State private var items: [MySubmission] = []
    @State private var loading = true
    @State private var errorText: String?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: colors.isDark)
            content
        }
        .navigationTitle(L("My messages"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink { ContactView() } label: {
                    Label(L("Contact us"), systemImage: "square.and.pencil")
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    @ViewBuilder
    private var content: some View {
        if loading && items.isEmpty {
            ProgressView().tint(colors.primary)
        } else if !auth.isSignedIn && items.isEmpty {
            emptyState(icon: "person.crop.circle", text: L("Sign in to see replies to your messages."))
        } else if let errorText, items.isEmpty {
            emptyState(icon: "wifi.exclamationmark", text: errorText)
        } else if items.isEmpty {
            emptyState(icon: "tray", text: L("No messages yet. Replies from the team will show here."))
        } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    ForEach(items) { item in
                        row(item)
                    }
                }
                .padding(20)
                .frame(maxWidth: 680)
                .frame(maxWidth: .infinity)
            }
        }
    }

    private func emptyState(icon: String, text: String) -> some View {
        VStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 32))
                .foregroundStyle(colors.textMuted)
            Text(text)
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(32)
    }

    private func row(_ item: MySubmission) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(L(kindLabel(item.kind)))
                    .scaledFont(size: 12, weight: .semibold)
                    .foregroundStyle(colors.textMuted)
                Spacer()
                Text(L(statusLabel(item.status)))
                    .scaledFont(size: 12, weight: .semibold)
                    .foregroundStyle(statusColor(item.status))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(statusColor(item.status).opacity(0.12), in: Capsule())
            }
            Text(item.title)
                .scaledFont(size: 15, weight: .semibold)
                .foregroundStyle(colors.text)
            if let detail = item.detail, !detail.isEmpty {
                Text(detail)
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textSecondary)
                    .lineLimit(4)
            }
            if let reply = item.reply, !reply.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text(L("Reply from the team"))
                        .scaledFont(size: 12, weight: .semibold)
                        .foregroundStyle(colors.primary)
                    Text(reply)
                        .scaledFont(size: 15)
                        .foregroundStyle(colors.text)
                        .textSelection(.enabled)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(colors.primary.opacity(0.07), in: .rect(cornerRadius: 12))
            }
            Text(formatted(item.createdAt))
                .scaledFont(size: 12)
                .foregroundStyle(colors.textMuted)
        }
        .padding(16)
        .background(colors.card, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(colors.glassBorder, lineWidth: 1))
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            items = try await CommunityService.mySubmissions()
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func kindLabel(_ kind: String) -> String {
        switch kind {
        case "report": return "Translation report"
        case "suggestion": return "Word suggestion"
        default: return "Message"
        }
    }

    private func statusLabel(_ status: String) -> String {
        switch status {
        case "in_progress": return "In progress"
        case "resolved": return "Answered"
        case "closed": return "Closed"
        default: return "Received"
        }
    }

    private func statusColor(_ status: String) -> Color {
        switch status {
        case "resolved": return colors.success
        case "in_progress": return colors.accent
        default: return colors.textMuted
        }
    }

    private func formatted(_ iso: String) -> String {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = parser.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
        guard let date else { return "" }
        return date.formatted(date: .abbreviated, time: .shortened)
    }
}
