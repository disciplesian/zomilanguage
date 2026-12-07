import SwiftUI

// Shared small pieces for the admin sections.

/// ISO-8601 dates from the server, shown as "7 Dec, 11:04".
nonisolated func adminDateString(_ iso: String?) -> String {
    guard let iso, !iso.isEmpty else { return "" }
    let parser = ISO8601DateFormatter()
    parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let date = parser.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
    guard let date else { return "" }
    return date.formatted(date: .abbreviated, time: .shortened)
}

/// A small rounded status label: Received, In progress, Answered, Closed.
struct AdminStatusChip: View {
    let status: String
    let colors: ThemeColors

    var body: some View {
        Text(L(label))
            .scaledFont(size: 12, weight: .semibold)
            .foregroundStyle(tint)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(tint.opacity(0.12), in: Capsule())
    }

    private var label: String {
        switch status {
        case "in_progress": return "In progress"
        case "resolved": return "Answered"
        case "closed": return "Closed"
        case "approved": return "Approved"
        case "rejected": return "Rejected"
        case "fixed": return "Fixed"
        case "dismissed": return "Dismissed"
        default: return "Received"
        }
    }

    private var tint: Color {
        switch status {
        case "resolved", "approved", "fixed": return colors.success
        case "in_progress": return colors.accent
        case "rejected", "closed", "dismissed": return colors.textMuted
        default: return colors.primary
        }
    }
}

/// A section's scroll wrapper: same padding and width limit everywhere.
struct AdminSectionScroll<Content: View>: View {
    let reload: (() async -> Void)?
    private let content: () -> Content

    init(reload: (() async -> Void)? = nil, @ViewBuilder content: @escaping () -> Content) {
        self.reload = reload
        self.content = content
    }

    var body: some View {
        ScrollView {
            content()
                .padding(16)
                .frame(maxWidth: 680)
                .frame(maxWidth: .infinity)
        }
        .refreshable { await reload?() }
    }
}

/// One metric: a number and its caption, for the overview cards.
struct AdminMetricCard: View {
    let value: String
    let label: String
    let tint: Color
    let colors: ThemeColors

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(value)
                .scaledFont(size: 26, weight: .bold)
                .foregroundStyle(tint)
                .contentTransition(.numericText())
            Text(L(label))
                .scaledFont(size: 12, weight: .medium)
                .foregroundStyle(colors.textMuted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(colors.card, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(colors.glassBorder, lineWidth: 1))
    }
}

/// Overview: queue counts, where verified answers came from, and the words
/// people searched for that the dictionary doesn't have yet.
struct AdminOverviewSection: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(AuthManager.self) private var auth

    @State private var moderation: AdminService.ModerationData?
    @State private var coverage: AdminService.VerifiedCoverage?
    @State private var loading = true
    @State private var errorText: String?
    @State private var dismissing: Set<String> = []

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        AdminSectionScroll(reload: { await load() }) { metrics }
            .task { await load() }
    }

    @ViewBuilder
    private var metrics: some View {
        if loading {
            ProgressView().tint(colors.primary).frame(maxWidth: .infinity).padding(.top, 60)
        } else if let errorText {
            VStack(spacing: 10) {
                Text(errorText)
                    .scaledFont(size: 14)
                    .foregroundStyle(colors.textSecondary)
                    .multilineTextAlignment(.center)
                Button(L("Try again")) { Task { await load() } }
                    .scaledFont(size: 15, weight: .semibold)
                    .foregroundStyle(colors.primary)
            }
            .padding(.top, 60)
        } else {
            VStack(alignment: .leading, spacing: 16) {
                if let moderation {
                    HStack(spacing: 10) {
                        AdminMetricCard(value: "\(moderation.suggestions?.count ?? moderation.counts?.suggestions ?? 0)",
                                        label: "Word suggestions", tint: colors.accent, colors: colors)
                        AdminMetricCard(value: "\(moderation.feedback?.count ?? moderation.counts?.feedback ?? 0)",
                                        label: "Messages", tint: colors.primary, colors: colors)
                        AdminMetricCard(value: "\(moderation.reports?.count ?? moderation.counts?.reports ?? 0)",
                                        label: "Reports", tint: colors.error, colors: colors)
                    }
                }
                if let coverage {
                    coverageCard(coverage)
                    if let missing = coverage.missing, !missing.isEmpty {
                        missingCard(missing)
                    }
                }
            }
        }
    }

    private func coverageCard(_ coverage: AdminService.VerifiedCoverage) -> some View {
        GlassCard(colors: colors) {
            VStack(alignment: .leading, spacing: 12) {
                Text(L("Where answers came from"))
                    .scaledFont(size: 15, weight: .semibold)
                    .foregroundStyle(colors.text)
                let answers = coverage.answers
                HStack(spacing: 10) {
                    AdminMetricCard(value: "\(answers?.correction ?? 0)", label: "Corrections", tint: colors.success, colors: colors)
                    AdminMetricCard(value: "\(answers?.verified ?? 0)", label: "Verified", tint: colors.success, colors: colors)
                    AdminMetricCard(value: "\(answers?.memory ?? 0)", label: "Saved", tint: colors.primary, colors: colors)
                    AdminMetricCard(value: "\(answers?.ai ?? 0)", label: "AI", tint: colors.accent, colors: colors)
                }
                Text(L("\(coverage.corrections ?? 0) saved corrections win over the dictionary and the AI on every app."))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
            }
        }
    }

    private func missingCard(_ missing: [AdminService.MissingWordRow]) -> some View {
        GlassCard(colors: colors) {
            VStack(alignment: .leading, spacing: 10) {
                Text(L("Missing words"))
                    .scaledFont(size: 15, weight: .semibold)
                    .foregroundStyle(colors.text)
                Text(L("People searched for these but the dictionary doesn't have them yet."))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textMuted)
                ForEach(missing.prefix(15)) { row in
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(row.word)
                                .scaledFont(size: 15, weight: .medium)
                                .foregroundStyle(colors.text)
                            Text(L(row.source == "zomi" ? "Zomi word" : "English word"))
                                .scaledFont(size: 11)
                                .foregroundStyle(colors.textMuted)
                        }
                        Spacer()
                        Text("\(row.hits ?? 0)")
                            .scaledFont(size: 13, weight: .semibold)
                            .foregroundStyle(colors.accent)
                        Button {
                            dismiss(row)
                        } label: {
                            Text(L("Dismiss"))
                                .scaledFont(size: 12, weight: .semibold)
                                .foregroundStyle(colors.textMuted)
                                .padding(.horizontal, 10)
                                .frame(minHeight: 32)
                                .background(colors.glassBorder.opacity(0.5), in: Capsule())
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(dismissing.contains(row.id))
                    }
                    .padding(.vertical, 6)
                    .overlay(alignment: .bottom) { Rectangle().fill(colors.glassBorder).frame(height: 1) }
                }
            }
        }
    }

    private func dismiss(_ row: AdminService.MissingWordRow) {
        Haptics.light()
        dismissing.insert(row.id)
        Task {
            defer { Task { @MainActor in dismissing.remove(row.id) } }
            do {
                try await AdminService.dismissMissingWord(row)
                await MainActor.run { coverage?.missing?.removeAll { $0.id == row.id } }
            } catch {
                Haptics.error()
            }
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            async let mod = AdminService.moderation()
            async let cov = try? AdminService.verifiedCoverage()
            moderation = try await mod
            coverage = await cov
            errorText = nil
        } catch {
            errorText = error.localizedDescription
        }
    }
}
