import SwiftUI

/// Card tint variants. Names are kept from the original design; each one maps
/// to a theme color: cyan → primary, pink → hibiscus, yellow → gold,
/// purple → tertiary, green → verified green.
enum GlassVariant {
    case standard
    case cyan
    case pink
    case yellow
    case purple
    case green

    func fill(_ colors: ThemeColors) -> Color {
        switch self {
        case .cyan: return colors.glassCyan
        case .pink: return colors.glassPink
        case .yellow: return colors.glassYellow
        case .purple: return colors.glassPurple
        case .green: return colors.glassGreen
        case .standard: return .clear
        }
    }

    func borderColor(_ colors: ThemeColors) -> Color {
        switch self {
        case .cyan: return colors.glassCyanBorder
        case .pink: return colors.glassPinkBorder
        case .yellow: return colors.glassYellowBorder
        case .purple: return colors.glassPurpleBorder
        case .green: return colors.glassGreenBorder
        case .standard: return colors.glassBorder
        }
    }
}

/// Solid card with a hairline border and a soft shadow. No blur, no glow.
/// `isDark` is accepted for older call sites and ignored: the palette decides.
struct GlassCard<Content: View>: View {
    let variant: GlassVariant
    let glow: Bool
    let padding: CGFloat
    let colors: ThemeColors
    @ViewBuilder let content: () -> Content

    init(
        variant: GlassVariant = .standard,
        glow: Bool = false,
        padding: CGFloat = 18,
        colors: ThemeColors,
        isDark: Bool = true,
        @ViewBuilder content: @escaping () -> Content
    ) {
        self.variant = variant
        self.glow = glow
        self.padding = padding
        self.colors = colors
        self.content = content
    }

    var body: some View {
        content()
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(colors.card)
                    .overlay {
                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .fill(variant.fill(colors))
                    }
            }
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(variant.borderColor(colors), lineWidth: 1)
            }
            .shadow(
                color: Color.black.opacity(colors.isDark ? 0.22 : (glow ? 0.08 : 0.05)),
                radius: glow ? 14 : 8,
                y: glow ? 6 : 3
            )
    }
}

/// Calm screen background: the theme canvas with a very soft vertical wash.
/// `isDark` and `showOrbs` are accepted for older call sites and ignored.
struct AppBackground: View {
    let colors: ThemeColors
    let isDark: Bool
    var showOrbs: Bool = false

    init(colors: ThemeColors, isDark: Bool = true, showOrbs: Bool = false) {
        self.colors = colors
        self.isDark = isDark
        self.showOrbs = showOrbs
    }

    var body: some View {
        LinearGradient(
            colors: [colors.background, colors.background, colors.backgroundSecondary],
            startPoint: .top,
            endPoint: .bottom
        )
        .ignoresSafeArea()
    }
}

/// Small tinted icon tile used in screen headers.
/// `gradient` is accepted for older call sites; the tile uses the theme.
struct HeaderIconTile: View {
    let systemImage: String
    let gradient: [Color]
    let borderColor: Color
    var size: CGFloat = 54

    var body: some View {
        let colors = ThemeColors.current
        RoundedRectangle(cornerRadius: 16, style: .continuous)
            .fill(colors.card)
            .overlay {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(colors.glassPink)
            }
            .frame(width: size, height: size)
            .overlay {
                Image(systemName: systemImage)
                    .scaledFont(size: size * 0.42, weight: .semibold)
                    .foregroundStyle(colors.secondary)
                    .allowsHitTesting(false)
            }
            .overlay {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .strokeBorder(colors.glassBorder, lineWidth: 1)
            }
            .accessibilityHidden(true)
    }
}

/// Small press-scale + haptic button style used for icon actions.
struct PressableButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(.rect)
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .opacity(configuration.isPressed ? 0.8 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

enum Haptics {
    static func light() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }
    static func medium() {
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }
    static func selection() {
        UISelectionFeedbackGenerator().selectionChanged()
    }
    static func success() {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }
    static func error() {
        UINotificationFeedbackGenerator().notificationOccurred(.error)
    }
    static func warning() {
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
    }
}
