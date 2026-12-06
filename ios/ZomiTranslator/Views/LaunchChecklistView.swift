import SwiftUI

/// Store-launch checklist: every remaining task to get Zomi Translator live on
/// both stores and on zomitranslator.com, with a checkbox for each. Ticks are
/// saved on this device, so the list survives app restarts.
struct LaunchChecklistView: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(\.horizontalSizeClass) private var sizeClass

    private static let storageKey = "launchChecklistDone"
    private static let groups: [(name: String, icon: String, items: [Item])] = [
        (
            "Google Play", "play.circle",
            [
                Item(id: "play-testers", title: "Add internal testers and share the opt-in link",
                     detail: "Play Console → Testing → Internal testing. Version 1.2.0 (4) is already published there."),
                Item(id: "play-content", title: "Fill in the app content forms",
                     detail: "Privacy policy URL, no ads, optional sign-in access, target audience, data safety, ads declaration."),
                Item(id: "play-rating", title: "Complete the content rating questionnaire",
                     detail: "Play Console → Policy → App content → Content rating. Free apps without violence rate Everyone."),
                Item(id: "play-closed-test", title: "Run the closed test (12 testers, 14 days)",
                     detail: "Google requires this for personal developer accounts created after November 2023, before production."),
                Item(id: "play-production", title: "Promote the release to production",
                     detail: "After the closed test: release 1.2.0 to production, staged or full."),
            ]
        ),
        (
            "Website and sign-in", "globe",
            [
                Item(id: "web-bundle", title: "Upload the cPanel bundle to public_html",
                     detail: "Fixes the empty /privacy page and refreshes /support and /terms on zomitranslator.com."),
                Item(id: "web-cron", title: "Set up the 15-minute sync cron job",
                     detail: "cPanel → Cron Jobs: run zomi-sync.php every 15 minutes so the site updates itself."),
                Item(id: "facebook-live", title: "Switch the Facebook app to Live",
                     detail: "developers.facebook.com → App settings. Until then only you can sign in with Facebook."),
                Item(id: "google-verify", title: "Submit Google branding verification",
                     detail: "Google Auth Platform → Publish app → submit. Until approved, the sign-in screen shows the Supabase address."),
                Item(id: "apple-web-keys", title: "Add Apple web sign-in keys (optional)",
                     detail: "Only the website and Android web sign-in wait for these; the iPhone app already uses Apple's native sheet."),
            ]
        ),
        (
            "Cleanup and checks", "sparkles",
            [
                Item(id: "retire-ios", title: "Remove the old App Store app from sale",
                     detail: "After the new app is approved: Pricing and Availability → remove from sale. Duplicate listings risk a 4.3 rejection."),
                Item(id: "retire-play", title: "Unpublish the old Google Play app",
                     detail: "After the new app is public: Play Console → the old app → Unpublish."),
                Item(id: "stripe", title: "Rotate the Stripe secret key",
                     detail: "The old key is still visible in past project history. Stripe dashboard → Developers → API keys → roll the secret key."),
                Item(id: "sync-test", title: "Test history sync on real devices",
                     detail: "Sign in on two devices with the same account and confirm translations, removals and favorites carry over."),
                Item(id: "zomime", title: "Publish the updated Expo app at zomi.me",
                     detail: "The zomi.me web build still runs the old sign-in."),
            ]
        ),
    ]

    private struct Item: Identifiable {
        let id: String
        let title: String
        let detail: String
    }

    @State private var done: Set<String> = []

    private var total: Int { Self.groups.reduce(0) { $0 + $1.items.count } }
    private var doneCount: Int { Self.groups.reduce(0) { $0 + $1.items.count(where: { done.contains($0.id) }) } }

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: true, showOrbs: true)

            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    header
                    progressCard

                    ForEach(Self.groups, id: \.name) { group in
                        section(group.name, icon: group.icon) {
                            GlassCard(padding: 0, colors: colors, isDark: true) {
                                VStack(spacing: 0) {
                                    ForEach(Array(group.items.enumerated()), id: \.element.id) { index, item in
                                        if index > 0 {
                                            Rectangle()
                                                .fill(colors.glassBorder)
                                                .frame(height: 1)
                                                .padding(.leading, 68)
                                        }
                                        row(item)
                                    }
                                }
                            }
                        }
                    }

                    Text("Ticks are saved on this device only.")
                        .font(.footnote)
                        .foregroundStyle(colors.textMuted)
                        .frame(maxWidth: .infinity)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 32)
                .frame(maxWidth: sizeClass == .regular ? 720 : .infinity)
                .frame(maxWidth: .infinity)
            }
        }
        .onAppear(perform: load)
        .navigationTitle(L("Launch Checklist"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private var header: some View {
        HStack(spacing: 14) {
            HeaderIconTile(
                systemImage: "checklist",
                gradient: [Color(hex: 0x00D9FF, alpha: 0.4), Color(hex: 0x6C5CE7, alpha: 0.4)],
                borderColor: colors.glassBorder
            )
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(L("Launch Checklist"))
                    .font(.title.bold())
                    .foregroundStyle(colors.text)
                Text(L("What is left before both stores go live"))
                    .font(.subheadline)
                    .foregroundStyle(colors.textSecondary)
            }
            Spacer()
        }
        .padding(.top, 8)
    }

    private var progressCard: some View {
        GlassCard(colors: colors, isDark: true) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(doneCount == total
                         ? L("All done — everything is live!")
                         : L("\(total - doneCount) of \(total) tasks left"))
                        .font(.headline)
                        .foregroundStyle(colors.text)
                    Spacer()
                    Text("\(doneCount)/\(total)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(colors.accent)
                }
                ProgressView(value: total == 0 ? 0 : Double(doneCount), total: Double(total))
                    .tint(doneCount == total ? colors.success : colors.accent)
            }
        }
    }

    private func row(_ item: Item) -> some View {
        let isDone = done.contains(item.id)
        return Button {
            toggle(item.id)
        } label: {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: isDone ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(isDone ? colors.success : colors.textMuted)
                    .frame(width: 32)
                    .padding(.top, 2)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 3) {
                    Text(L(item.title))
                        .font(.body.weight(isDone ? .regular : .medium))
                        .foregroundStyle(isDone ? colors.textMuted : colors.text)
                        .strikethrough(isDone)
                        .multilineTextAlignment(.leading)
                    Text(L(item.detail))
                        .font(.footnote)
                        .foregroundStyle(colors.textMuted)
                        .multilineTextAlignment(.leading)
                }
                Spacer()
            }
            .padding(16)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(item.title), \(isDone ? "done" : "not done")")
        .accessibilityAddTraits(.isButton)
        .accessibilityHint(isDone ? L("Double-tap to mark as not done") : L("Double-tap to mark as done"))
    }

    private func section(_ title: String, icon: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(L(title), systemImage: icon)
                .font(.title3.bold())
                .foregroundStyle(colors.text)
                .accessibilityAddTraits(.isHeader)
            content()
        }
    }

    private func load() {
        let saved = UserDefaults.standard.string(forKey: Self.storageKey) ?? ""
        done = Set(saved.split(separator: ",").map(String.init))
    }

    private func toggle(_ id: String) {
        if done.contains(id) {
            done.remove(id)
            Haptics.light()
        } else {
            done.insert(id)
            Haptics.selection()
            if doneCount == total {
                Haptics.success()
            }
        }
        UserDefaults.standard.set(done.sorted().joined(separator: ","), forKey: Self.storageKey)
    }
}
