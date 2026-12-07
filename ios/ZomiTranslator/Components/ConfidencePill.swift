import SwiftUI

/// The confidence label shown above a translation result.
struct ConfidencePill: View {
    let level: ConfidenceLevel

    private var tint: Color {
        let c = ThemeColors.current
        switch level {
        case .verified, .highChecked, .high: return c.success
        case .medium: return c.accent
        case .low: return c.warning
        case .saved: return c.textMuted
        }
    }

    var body: some View {
        Label(level.title, systemImage: level.symbol)
            .font(.footnote.weight(.medium))
            .foregroundStyle(tint)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(tint.opacity(0.12), in: Capsule())
            .accessibilityElement(children: .combine)
    }
}
