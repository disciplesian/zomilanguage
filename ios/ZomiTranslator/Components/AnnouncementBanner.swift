import SwiftUI

/// The newest live announcement for iPhone, until the person closes it.
/// Staff post these from the admin console; closed ones stay closed.
struct AnnouncementBanner: View {
    @Environment(ThemeManager.self) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("dismissedAnnouncements") private var dismissedRaw = ""
    @State private var item: Announcement?

    private var dismissed: [String] {
        dismissedRaw.split(separator: "\n").map(String.init)
    }

    var body: some View {
        let colors = theme.colors
        Group {
            if let item {
                HStack(alignment: .top, spacing: 12) {
                    Image("ZomiMark")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 36, height: 36)
                        .clipShape(.rect(cornerRadius: 9))
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title)
                            .scaledFont(size: 15, weight: .semibold)
                            .foregroundStyle(colors.text)
                        if !item.body.isEmpty {
                            Text(item.body)
                                .scaledFont(size: 15)
                                .foregroundStyle(colors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityElement(children: .combine)
                    Button {
                        Haptics.light()
                        close(item)
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(colors.textSecondary)
                            .frame(width: 44, height: 44)
                            .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L("Close"))
                    .padding(.top, -10)
                    .padding(.trailing, -10)
                }
                .padding(14)
                .background(colors.accent.opacity(0.10), in: .rect(cornerRadius: 16))
                .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(colors.accent.opacity(0.35), lineWidth: 1) }
                .transition(reduceMotion ? .opacity : .move(edge: .top).combined(with: .opacity))
            }
        }
        .task {
            let all = await CommunityService.announcements()
            let next = all.first { !dismissed.contains($0.id) }
            withAnimation(reduceMotion ? nil : .spring(response: 0.4, dampingFraction: 0.85)) { item = next }
        }
    }

    private func close(_ announcement: Announcement) {
        dismissedRaw = (dismissed + [announcement.id]).suffix(50).joined(separator: "\n")
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.25)) { item = nil }
    }
}
