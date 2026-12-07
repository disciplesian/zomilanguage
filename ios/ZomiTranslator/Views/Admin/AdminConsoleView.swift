import SwiftUI

/// The admin console on iPhone and iPad. Staff only: it loads the signed-in
/// person's role first and always shows the exact reason when the console
/// cannot open, instead of hiding the entry.
struct AdminConsoleView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(AuthManager.self) private var auth

    enum Section: String, CaseIterable, Identifiable {
        case overview, review, feedback, reports, announcements
        var id: String { rawValue }

        var label: String {
            switch self {
            case .overview: return "Overview"
            case .review: return "Review"
            case .feedback: return "Inbox"
            case .reports: return "Reports"
            case .announcements: return "Announcements"
            }
        }

        var icon: String {
            switch self {
            case .overview: return "gauge"
            case .review: return "text.badge.checkmark"
            case .feedback: return "envelope"
            case .reports: return "flag"
            case .announcements: return "megaphone"
            }
        }
    }

    @State private var profile: AdminService.AdminProfile?
    @State private var loading = true
    @State private var errorText: String?

    private var colors: ThemeColors { theme.colors }
    private var capabilities: Set<String> {
        AdminService.capabilities(for: profile?.role ?? "user")
    }

    private var sections: [Section] {
        var list: [Section] = []
        if capabilities.contains("view") { list.append(.overview) }
        if capabilities.contains("content") || capabilities.contains("moderate") { list.append(.review) }
        if capabilities.contains("moderate") { list.append(.feedback) }
        if capabilities.contains("content") || capabilities.contains("moderate") { list.append(.reports) }
        if capabilities.contains("view") { list.append(.announcements) }
        return list
    }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: colors.isDark)
            content
        }
        .navigationTitle(L("Admin console"))
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    @ViewBuilder
    private var content: some View {
        if loading {
            ProgressView().tint(colors.primary)
        } else if !auth.isSignedIn {
            stateView(icon: "person.crop.circle.badge.exclamationmark", title: "Not signed in",
                      text: "Sign in with your staff account to open the console.")
        } else if let errorText {
            stateView(icon: "wifi.exclamationmark", title: "Could not load", text: errorText)
        } else if let profile {
            if capabilities.isEmpty {
                stateView(icon: "lock", title: "Not staff",
                          text: "\(profile.email ?? "This account") doesn't have an admin role. Ask the super admin to give you one.")
            } else if sections.isEmpty {
                stateView(icon: "lock", title: "Not staff",
                          text: "Your role has no console sections.")
            } else {
                console(profile)
            }
        } else {
            stateView(icon: "person.crop.circle.badge.exclamationmark", title: "Not signed in",
                      text: "Sign in with your staff account to open the console.")
        }
    }

    private func console(_ profile: AdminService.AdminProfile) -> some View {
        AdminConsoleSections(initial: sections.first ?? .overview, sections: sections, role: profile.role)
    }

    private func stateView(icon: String, title: String, text: String) -> some View {
        VStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 34))
                .foregroundStyle(colors.textMuted)
            Text(L(title))
                .scaledFont(size: 17, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(text)
                .scaledFont(size: 14)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 420)
            if !auth.isSignedIn {
                Text(L("Sign in from the Account section on the Settings screen, then come back here."))
                    .scaledFont(size: 13)
                    .foregroundStyle(colors.textMuted)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(32)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        guard auth.isSignedIn else {
            profile = nil
            errorText = nil
            return
        }
        do {
            profile = try await AdminService.profile()
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }
}

/// The picker and the one visible section, kept separate so switching
/// sections rebuilds only the content.
private struct AdminConsoleSections: View {
    @State private var selection: AdminConsoleView.Section
    let sections: [AdminConsoleView.Section]
    let role: String

    init(initial: AdminConsoleView.Section, sections: [AdminConsoleView.Section], role: String) {
        _selection = State(initialValue: initial)
        self.sections = sections
        self.role = role
    }

    var body: some View {
        VStack(spacing: 0) {
            Picker(L("Console section"), selection: $selection) {
                ForEach(sections) { section in
                    Label(L(section.label), systemImage: section.icon).tag(section)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .sensoryFeedback(.selection, trigger: selection)

            switch selection {
            case .overview: AdminOverviewSection()
            case .review: AdminReviewSection()
            case .feedback: AdminFeedbackSection()
            case .reports: AdminReportsSection()
            case .announcements: AdminAnnouncementsSection()
            }
        }
    }
}
