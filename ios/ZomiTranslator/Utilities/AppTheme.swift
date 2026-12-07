import SwiftUI

/// Hex color convenience initializer used across the theme.
extension Color {
    init(hex: UInt, alpha: Double = 1.0) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: alpha
        )
    }
}

/// Full color palette. Token names are kept from the original design system so
/// every screen keeps compiling; the values now come from the Zomi logo
/// (ink navy, hibiscus red, hornbill gold) instead of neon.
struct ThemeColors {
    let isDark: Bool

    let primary: Color
    /// Text and icons drawn on top of `primary` (buttons, selected chips).
    let onPrimary: Color
    let primaryLight: Color
    let secondary: Color
    let accent: Color
    let tertiary: Color
    let success: Color
    let successLight: Color
    let warning: Color
    let error: Color

    let background: Color
    let backgroundSecondary: Color
    let backgroundTertiary: Color

    /// Solid card fill.
    let card: Color
    let surface: Color
    let glass: Color
    let glassBorder: Color
    let glassHighlight: Color

    let glassCyan: Color
    let glassCyanBorder: Color
    let glassPink: Color
    let glassPinkBorder: Color
    let glassYellow: Color
    let glassYellowBorder: Color
    let glassPurple: Color
    let glassPurpleBorder: Color
    let glassGreen: Color
    let glassGreenBorder: Color

    let text: Color
    let textSecondary: Color
    let textMuted: Color

    let tabBar: Color
    let tabBarUI: UIColor
    let hairlineUI: UIColor

    /// Builds a palette from a handful of base colors.
    private static func make(
        isDark: Bool,
        bg: UInt, bg2: UInt, bg3: UInt,
        card: UInt, border: UInt,
        ink: UInt,
        primary: UInt, onPrimary: UInt, primaryLight: UInt,
        secondary: UInt, accent: UInt, tertiary: UInt,
        success: UInt, successLight: UInt, warning: UInt, error: UInt,
        mutedAlpha: Double
    ) -> ThemeColors {
        let tint: Double = isDark ? 0.16 : 0.08
        let tintBorder: Double = isDark ? 0.40 : 0.26
        return ThemeColors(
            isDark: isDark,
            primary: Color(hex: primary),
            onPrimary: Color(hex: onPrimary),
            primaryLight: Color(hex: primaryLight),
            secondary: Color(hex: secondary),
            accent: Color(hex: accent),
            tertiary: Color(hex: tertiary),
            success: Color(hex: success),
            successLight: Color(hex: successLight),
            warning: Color(hex: warning),
            error: Color(hex: error),
            background: Color(hex: bg),
            backgroundSecondary: Color(hex: bg2),
            backgroundTertiary: Color(hex: bg3),
            card: Color(hex: card),
            surface: Color(hex: ink, alpha: isDark ? 0.07 : 0.045),
            glass: Color(hex: card),
            glassBorder: Color(hex: border),
            glassHighlight: Color(hex: ink, alpha: isDark ? 0.14 : 0.10),
            glassCyan: Color(hex: primary, alpha: tint),
            glassCyanBorder: Color(hex: primary, alpha: tintBorder),
            glassPink: Color(hex: secondary, alpha: tint),
            glassPinkBorder: Color(hex: secondary, alpha: tintBorder),
            glassYellow: Color(hex: accent, alpha: tint + 0.04),
            glassYellowBorder: Color(hex: accent, alpha: tintBorder + 0.06),
            glassPurple: Color(hex: tertiary, alpha: tint),
            glassPurpleBorder: Color(hex: tertiary, alpha: tintBorder),
            glassGreen: Color(hex: success, alpha: tint),
            glassGreenBorder: Color(hex: success, alpha: tintBorder),
            text: Color(hex: ink),
            textSecondary: Color(hex: ink, alpha: 0.84),
            textMuted: Color(hex: ink, alpha: mutedAlpha),
            tabBar: Color(hex: bg, alpha: 0.96),
            tabBarUI: UIColor(Color(hex: bg, alpha: 0.97)),
            hairlineUI: UIColor(Color(hex: border))
        )
    }

    /// Ivory and hibiscus — the default light theme.
    static let ivory = make(
        isDark: false,
        bg: 0xF6F1E8, bg2: 0xEFE8DB, bg3: 0xE6DED0,
        card: 0xFFFCF6, border: 0xE6DED0,
        ink: 0x1D2848,
        primary: 0x1D2848, onPrimary: 0xFFFCF6, primaryLight: 0x3A4A78,
        secondary: 0xC7303E, accent: 0xB98118, tertiary: 0x2B3A66,
        success: 0x2F6B4F, successLight: 0x4E8A6C, warning: 0xB7791F, error: 0xB42335,
        mutedAlpha: 0.62
    )

    /// Midnight hornbill — dark night with gold and red.
    static let midnight = make(
        isDark: true,
        bg: 0x12151F, bg2: 0x1A1E2B, bg3: 0x232838,
        card: 0x1C2030, border: 0x2C3245,
        ink: 0xF3EDE2,
        primary: 0xE0A73A, onPrimary: 0x12151F, primaryLight: 0xEBC072,
        secondary: 0xE2525E, accent: 0xE0A73A, tertiary: 0x9AA6D6,
        success: 0x5FB38A, successLight: 0x86CBA8, warning: 0xE0A73A, error: 0xF0707A,
        mutedAlpha: 0.64
    )

    /// Royal indigo — the logo's own background with gold.
    static let indigo = make(
        isDark: true,
        bg: 0x1B1F4A, bg2: 0x23285A, bg3: 0x2C3268,
        card: 0x252A5C, border: 0x383F78,
        ink: 0xF5EFE3,
        primary: 0xE8B04A, onPrimary: 0x1B1F4A, primaryLight: 0xF0C77D,
        secondary: 0xEF5B66, accent: 0xE8B04A, tertiary: 0xB3B9F0,
        success: 0x6CC49A, successLight: 0x93D6B5, warning: 0xE8B04A, error: 0xFF8088,
        mutedAlpha: 0.66
    )

    /// Highland green — forest green with cream.
    static let highland = make(
        isDark: true,
        bg: 0x15281F, bg2: 0x1C3328, bg3: 0x243E31,
        card: 0x1E362A, border: 0x30503F,
        ink: 0xF1EAD8,
        primary: 0xF1EAD8, onPrimary: 0x15281F, primaryLight: 0xFFF8E8,
        secondary: 0xD9534F, accent: 0xD9A441, tertiary: 0xA9C9B6,
        success: 0x7FC79B, successLight: 0xA3D9B7, warning: 0xD9A441, error: 0xF07A76,
        mutedAlpha: 0.66
    )

    /// Christmas snowy day — warm snow white, berry red, pine green and star gold.
    static let christmas = make(
        isDark: false,
        bg: 0xF7F4EE, bg2: 0xF0EBE1, bg3: 0xE8E1D4,
        card: 0xFFFFFF, border: 0xE6DED0,
        ink: 0x1D2848,
        primary: 0xC8323F, onPrimary: 0xFFFFFF, primaryLight: 0xDA5A65,
        secondary: 0x1F6B47, accent: 0xB8862B, tertiary: 0x2B3A66,
        success: 0x1F6B47, successLight: 0x3E8A63, warning: 0xB7791F, error: 0xB42335,
        mutedAlpha: 0.62
    )

    /// Christmas night — pine night, berry red, star gold and snow cream.
    static let christmasNight = make(
        isDark: true,
        bg: 0x0F241A, bg2: 0x133022, bg3: 0x193B2A,
        card: 0x163627, border: 0x2A5642,
        ink: 0xF7EFDF,
        primary: 0xE04A55, onPrimary: 0xFFF8EC, primaryLight: 0xE86B74,
        secondary: 0xE6B34A, accent: 0xE6B34A, tertiary: 0xA8D3BC,
        success: 0x7FC79B, successLight: 0xA3D9B7, warning: 0xE6B34A, error: 0xFF8A8A,
        mutedAlpha: 0.66
    )

    /// Kept for older call sites.
    static var dark: ThemeColors { midnight }
    static var light: ThemeColors { ivory }

    /// The palette in use, for places without the environment (helpers, static styles).
    static var current: ThemeColors = .ivory
}

/// The themes a person can pick in Settings › Appearance.
enum AppThemeID: String, CaseIterable, Identifiable {
    case ivory
    case midnight
    case indigo
    case highland
    case christmas
    case christmasNight
    case system

    var id: String { rawValue }

    var label: String {
        switch self {
        case .ivory: return "Ivory and hibiscus"
        case .midnight: return "Midnight hornbill"
        case .indigo: return "Royal indigo"
        case .highland: return "Highland green"
        case .christmas: return "Christmas snowy day"
        case .christmasNight: return "Christmas night"
        case .system: return "Match system"
        }
    }

    var subtitle: String {
        switch self {
        case .ivory: return "Light, warm ivory with ink and red"
        case .midnight: return "Dark night with gold and red"
        case .indigo: return "Rich indigo with gold"
        case .highland: return "Forest green with cream"
        case .christmas: return "Bright snow white with berry red and pine"
        case .christmasNight: return "Pine green night with berry red and gold"
        case .system: return "Ivory by day, Midnight by night"
        }
    }

    /// Swatches shown in the picker: canvas, card, accents.
    var swatches: [Color] {
        switch self {
        case .ivory: return [Color(hex: 0xF6F1E8), Color(hex: 0x1D2848), Color(hex: 0xC7303E), Color(hex: 0xD99A2B)]
        case .midnight: return [Color(hex: 0x12151F), Color(hex: 0x1C2030), Color(hex: 0xE0A73A), Color(hex: 0xE2525E)]
        case .indigo: return [Color(hex: 0x1B1F4A), Color(hex: 0x2C3268), Color(hex: 0xE8B04A), Color(hex: 0xEF5B66)]
        case .highland: return [Color(hex: 0x15281F), Color(hex: 0x243E31), Color(hex: 0xF1EAD8), Color(hex: 0xD9534F)]
        case .christmas: return [Color(hex: 0xF7F4EE), Color(hex: 0xC8323F), Color(hex: 0x1F6B47), Color(hex: 0xD9A441)]
        case .christmasNight: return [Color(hex: 0x0F241A), Color(hex: 0x193B2A), Color(hex: 0xE04A55), Color(hex: 0xE6B34A)]
        case .system: return [Color(hex: 0xF6F1E8), Color(hex: 0x12151F), Color(hex: 0xC7303E), Color(hex: 0xE0A73A)]
        }
    }
}

/// How much Christmas decoration to show.
enum HolidayDecorations: String, CaseIterable, Identifiable {
    case full
    case lights
    case off

    var id: String { rawValue }

    var label: String {
        switch self {
        case .full: return "Lights, tree and snow"
        case .lights: return "Lights only"
        case .off: return "Off"
        }
    }

    var showsLights: Bool { self != .off }
    var showsTreeAndSnow: Bool { self == .full }
}

extension AppThemeID {
    /// The Christmas themes, hidden from the picker outside the season unless in use.
    var isChristmas: Bool { self == .christmas || self == .christmasNight }
}

/// Christmas season: December 1 to January 6.
enum HolidaySeason {
    static func isChristmas(_ date: Date = .now) -> Bool {
        let parts = Calendar.current.dateComponents([.month, .day], from: date)
        guard let month = parts.month, let day = parts.day else { return false }
        return month == 12 || (month == 1 && day <= 6)
    }
}

/// Observable theme manager with the persisted theme and holiday decorations.
@Observable
final class ThemeManager {
    private static let themeKey = "zomi_theme_id"
    private static let decorationsKey = "zomi_holiday_decorations"
    private static let greetingKey = "zomi_holiday_greeting"
    private static let splashKey = "zomi_holiday_splash"
    private static let lightsOffKey = "zomi_holiday_lights_off"

    /// Tapping the Christmas tree turns the room lights off: the app goes to
    /// Christmas night with a full moon until the tree is tapped again.
    var lightsOff: Bool {
        didSet {
            UserDefaults.standard.set(lightsOff, forKey: Self.lightsOffKey)
            syncCurrent()
        }
    }

    /// The room is dark only while the tree is on screen to switch it back.
    var isMoonlit: Bool { lightsOff && decorations.showsTreeAndSnow }

    /// Shows the Christmas greeting card on Translate during the season.
    var showsGreetingCard: Bool {
        didSet { UserDefaults.standard.set(showsGreetingCard, forKey: Self.greetingKey) }
    }

    /// Shows the Christmas lights, snow and greeting on the opening screen.
    var showsFestiveSplash: Bool {
        didSet { UserDefaults.standard.set(showsFestiveSplash, forKey: Self.splashKey) }
    }

    /// The theme the person picked, or nil when they never picked one.
    private var chosenTheme: AppThemeID? {
        didSet {
            UserDefaults.standard.set(chosenTheme?.rawValue, forKey: Self.themeKey)
            syncCurrent()
        }
    }

    private var chosenDecorations: HolidayDecorations? {
        didSet { UserDefaults.standard.set(chosenDecorations?.rawValue, forKey: Self.decorationsKey) }
    }

    /// Updated by the root view from @Environment(\.colorScheme).
    var systemIsDark: Bool = false {
        didSet { syncCurrent() }
    }

    init() {
        let defaults = UserDefaults.standard
        chosenTheme = defaults.string(forKey: Self.themeKey).flatMap(AppThemeID.init(rawValue:))
        chosenDecorations = defaults.string(forKey: Self.decorationsKey).flatMap(HolidayDecorations.init(rawValue:))
        showsGreetingCard = defaults.object(forKey: Self.greetingKey) as? Bool ?? true
        showsFestiveSplash = defaults.object(forKey: Self.splashKey) as? Bool ?? true
        lightsOff = defaults.bool(forKey: Self.lightsOffKey)
        syncCurrent()
    }

    /// The selected theme. During the Christmas season the default is Christmas:
    /// snowy day in light mode, Christmas night in dark mode. After the season a
    /// Christmas pick goes back to the everyday theme.
    var theme: AppThemeID {
        get {
            let christmas = HolidaySeason.isChristmas()
            if let chosenTheme {
                if chosenTheme.isChristmas && !christmas { return .ivory }
                return chosenTheme
            }
            guard christmas else { return .ivory }
            return systemIsDark ? .christmasNight : .christmas
        }
        set { chosenTheme = newValue }
    }

    /// Whether the person kept the seasonal default instead of picking a theme.
    var usesSeasonalDefault: Bool { chosenTheme == nil }

    /// Decorations default to the full set during the season, and off outside it.
    var decorations: HolidayDecorations {
        get {
            guard HolidaySeason.isChristmas() else { return .off }
            return chosenDecorations ?? .full
        }
        set {
            chosenDecorations = newValue
            syncCurrent()
        }
    }

    var isChristmasSeason: Bool { HolidaySeason.isChristmas() }

    private var resolved: AppThemeID {
        theme == .system ? (systemIsDark ? .midnight : .ivory) : theme
    }

    var colors: ThemeColors {
        if isMoonlit { return .christmasNight }
        switch resolved {
        case .ivory, .system: return .ivory
        case .midnight: return .midnight
        case .indigo: return .indigo
        case .highland: return .highland
        case .christmas: return .christmas
        case .christmasNight: return .christmasNight
        }
    }

    var isDark: Bool { colors.isDark }

    var preferredColorScheme: ColorScheme? {
        if isMoonlit { return .dark }
        // The seasonal default follows the phone's light or dark mode, like Match system.
        if theme == .system || (usesSeasonalDefault && theme.isChristmas) { return nil }
        return colors.isDark ? .dark : .light
    }

    private func syncCurrent() {
        ThemeColors.current = colors
    }
}
