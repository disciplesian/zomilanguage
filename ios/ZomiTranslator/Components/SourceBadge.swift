import SwiftUI

/// Verified, AI or Offline: where a result came from. Shown on every result.
struct SourceBadge: View {
    let source: ResultSource

    private var title: String {
        switch source {
        case .verified: L("Verified")
        case .ai: L("AI")
        case .offline: L("Offline")
        }
    }

    private var symbol: String {
        switch source {
        case .verified: "checkmark.seal.fill"
        case .ai: "sparkles"
        case .offline: "wifi.slash"
        }
    }

    private var tint: Color {
        switch source {
        case .verified: ThemeColors.current.success
        case .ai: ThemeColors.current.isDark ? Color(hex: 0xE6B34A) : Color(hex: 0x9A6A0E)
        case .offline: ThemeColors.current.textMuted
        }
    }

    var body: some View {
        Label(title, systemImage: symbol)
            .font(.caption.weight(.medium))
            .foregroundStyle(tint)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(tint.opacity(0.16), in: Capsule())
            .overlay { Capsule().strokeBorder(tint.opacity(0.35), lineWidth: 1) }
            .accessibilityLabel(accessibilityText)
    }

    private var accessibilityText: String {
        switch source {
        case .verified: L("Verified by the dictionary")
        case .ai: L("Written by AI")
        case .offline: L("Saved on this phone")
        }
    }
}
