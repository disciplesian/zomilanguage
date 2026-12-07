package com.zomitranslator.app.ui.theme

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import java.util.Calendar

/** One theme's colours. Matches the iPhone app's ThemeColors. */
data class Palette(
    val isDark: Boolean,
    val bg: Color,
    val bg2: Color,
    val bg3: Color,
    val card: Color,
    val border: Color,
    val ink: Color,
    val primary: Color,
    val onPrimary: Color,
    val primaryLight: Color,
    /** Hibiscus red (or the theme's red). */
    val secondary: Color,
    /** Hornbill gold. */
    val accent: Color,
    val tertiary: Color,
    val success: Color,
    val warning: Color,
    val error: Color,
    val mutedAlpha: Float,
)

private fun c(hex: Long) = Color(0xFF000000 or hex)

object Palettes {
    val Ivory = Palette(
        isDark = false,
        bg = c(0xF6F1E8), bg2 = c(0xEFE8DB), bg3 = c(0xE6DED0),
        card = c(0xFFFCF6), border = c(0xE6DED0), ink = c(0x1D2848),
        primary = c(0x1D2848), onPrimary = c(0xFFFCF6), primaryLight = c(0x3A4A78),
        secondary = c(0xC7303E), accent = c(0xB98118), tertiary = c(0x2B3A66),
        success = c(0x2F6B4F), warning = c(0xB7791F), error = c(0xB42335), mutedAlpha = 0.62f,
    )
    val Midnight = Palette(
        isDark = true,
        bg = c(0x12151F), bg2 = c(0x1A1E2B), bg3 = c(0x232838),
        card = c(0x1C2030), border = c(0x2C3245), ink = c(0xF3EDE2),
        primary = c(0xE0A73A), onPrimary = c(0x12151F), primaryLight = c(0xEBC072),
        secondary = c(0xE2525E), accent = c(0xE0A73A), tertiary = c(0x9AA6D6),
        success = c(0x5FB38A), warning = c(0xE0A73A), error = c(0xF0707A), mutedAlpha = 0.64f,
    )
    val Indigo = Palette(
        isDark = true,
        bg = c(0x1B1F4A), bg2 = c(0x23285A), bg3 = c(0x2C3268),
        card = c(0x252A5C), border = c(0x383F78), ink = c(0xF5EFE3),
        primary = c(0xE8B04A), onPrimary = c(0x1B1F4A), primaryLight = c(0xF0C77D),
        secondary = c(0xEF5B66), accent = c(0xE8B04A), tertiary = c(0xB3B9F0),
        success = c(0x6CC49A), warning = c(0xE8B04A), error = c(0xFF8088), mutedAlpha = 0.66f,
    )
    val Highland = Palette(
        isDark = true,
        bg = c(0x15281F), bg2 = c(0x1C3328), bg3 = c(0x243E31),
        card = c(0x1E362A), border = c(0x30503F), ink = c(0xF1EAD8),
        primary = c(0xF1EAD8), onPrimary = c(0x15281F), primaryLight = c(0xFFF8E8),
        secondary = c(0xD9534F), accent = c(0xD9A441), tertiary = c(0xA9C9B6),
        success = c(0x7FC79B), warning = c(0xD9A441), error = c(0xF07A76), mutedAlpha = 0.66f,
    )
    /** Christmas snowy day: warm snow white, berry red, pine green and star gold. */
    val Christmas = Palette(
        isDark = false,
        bg = c(0xF7F4EE), bg2 = c(0xF0EBE1), bg3 = c(0xE8E1D4),
        card = c(0xFFFFFF), border = c(0xE6DED0), ink = c(0x1D2848),
        primary = c(0xC8323F), onPrimary = c(0xFFFFFF), primaryLight = c(0xDA5A65),
        secondary = c(0x1F6B47), accent = c(0xB8862B), tertiary = c(0x2B3A66),
        success = c(0x1F6B47), warning = c(0xB7791F), error = c(0xB42335), mutedAlpha = 0.62f,
    )
    /** Christmas night: pine night, berry red, star gold and snow cream. */
    val ChristmasNight = Palette(
        isDark = true,
        bg = c(0x0F241A), bg2 = c(0x133022), bg3 = c(0x193B2A),
        card = c(0x163627), border = c(0x2A5642), ink = c(0xF7EFDF),
        primary = c(0xE04A55), onPrimary = c(0xFFF8EC), primaryLight = c(0xE86B74),
        secondary = c(0xE6B34A), accent = c(0xE6B34A), tertiary = c(0xA8D3BC),
        success = c(0x7FC79B), warning = c(0xE6B34A), error = c(0xFF8A8A), mutedAlpha = 0.66f,
    )
}

/** The themes a person can pick in Settings › Appearance. */
enum class AppThemeId(val label: String, val subtitle: String, val swatches: List<Color>) {
    IVORY("Ivory and hibiscus", "Light, warm ivory with ink and red", listOf(c(0xF6F1E8), c(0x1D2848), c(0xC7303E), c(0xD99A2B))),
    MIDNIGHT("Midnight hornbill", "Dark night with gold and red", listOf(c(0x12151F), c(0x1C2030), c(0xE0A73A), c(0xE2525E))),
    INDIGO("Royal indigo", "Rich indigo with gold", listOf(c(0x1B1F4A), c(0x2C3268), c(0xE8B04A), c(0xEF5B66))),
    HIGHLAND("Highland green", "Forest green with cream", listOf(c(0x15281F), c(0x243E31), c(0xF1EAD8), c(0xD9534F))),
    CHRISTMAS("Christmas snowy day", "Bright snow white with berry red and pine", listOf(c(0xF7F4EE), c(0xC8323F), c(0x1F6B47), c(0xD9A441))),
    CHRISTMAS_NIGHT("Christmas night", "Pine green night with berry red and gold", listOf(c(0x0F241A), c(0x193B2A), c(0xE04A55), c(0xE6B34A))),
    SYSTEM("Match system", "Ivory by day, Midnight by night", listOf(c(0xF6F1E8), c(0x12151F), c(0xC7303E), c(0xE0A73A)));

    val isChristmas get() = this == CHRISTMAS || this == CHRISTMAS_NIGHT
}

/** How much Christmas decoration to show. */
enum class HolidayDecorations(val label: String) {
    FULL("Lights, tree and snow"),
    LIGHTS("Lights only"),
    OFF("Off");

    val showsLights get() = this != OFF
    val showsTreeAndSnow get() = this == FULL
}

object HolidaySeason {
    /** December 1 to January 6. */
    fun isChristmas(now: Calendar = Calendar.getInstance()): Boolean {
        val month = now.get(Calendar.MONTH)
        val day = now.get(Calendar.DAY_OF_MONTH)
        return month == Calendar.DECEMBER || (month == Calendar.JANUARY && day <= 6)
    }
}

/** Remembers the theme and decorations, and exposes the palette in use as Compose state. */
object ThemeStore {
    private const val PREFS = "appearance"
    private const val KEY_THEME = "theme_id"
    private const val KEY_DECORATIONS = "holiday_decorations"
    private const val KEY_GREETING = "holiday_greeting"
    private const val KEY_SPLASH = "holiday_splash"
    private const val KEY_LIGHTS_OFF = "holiday_lights_off"

    private var appContext: Context? = null
    private var chosenTheme by mutableStateOf<AppThemeId?>(null)
    private var chosenDecorations by mutableStateOf<HolidayDecorations?>(null)
    private var chosenGreeting by mutableStateOf<Boolean?>(null)
    private var chosenSplash by mutableStateOf<Boolean?>(null)
    private var lightsOffState by mutableStateOf(false)

    /** Tapping the Christmas tree turns the room lights off until it is tapped again. */
    var lightsOff: Boolean
        get() = lightsOffState
        set(value) {
            lightsOffState = value
            appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putBoolean(KEY_LIGHTS_OFF, value)?.apply()
        }

    /** Moonlit Christmas night, only while the tree is shown to switch it back. */
    val isMoonlit: Boolean get() = lightsOffState && decorations.showsTreeAndSnow

    /** Set by AppTheme from the phone's dark mode. */
    var systemIsDark by mutableStateOf(false)

    fun initialize(context: Context) {
        if (appContext != null) return
        appContext = context.applicationContext
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        chosenTheme = prefs.getString(KEY_THEME, null)?.let { runCatching { AppThemeId.valueOf(it) }.getOrNull() }
        chosenDecorations = prefs.getString(KEY_DECORATIONS, null)?.let { runCatching { HolidayDecorations.valueOf(it) }.getOrNull() }
        chosenGreeting = if (prefs.contains(KEY_GREETING)) prefs.getBoolean(KEY_GREETING, true) else null
        chosenSplash = if (prefs.contains(KEY_SPLASH)) prefs.getBoolean(KEY_SPLASH, true) else null
        lightsOffState = prefs.getBoolean(KEY_LIGHTS_OFF, false)
    }

    val isChristmasSeason: Boolean get() = HolidaySeason.isChristmas()

    /**
     * The picked theme. During the season the default is Christmas: snowy day in light
     * mode, Christmas night in dark mode. After the season a Christmas pick goes back to Ivory.
     */
    var theme: AppThemeId
        get() {
            val picked = chosenTheme
            if (picked != null) return if (picked.isChristmas && !isChristmasSeason) AppThemeId.IVORY else picked
            if (!isChristmasSeason) return AppThemeId.IVORY
            return if (systemIsDark) AppThemeId.CHRISTMAS_NIGHT else AppThemeId.CHRISTMAS
        }
        set(value) {
            chosenTheme = value
            appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putString(KEY_THEME, value.name)?.apply()
        }

    /** Full decorations by default in season, always off outside it. */
    var decorations: HolidayDecorations
        get() = if (!isChristmasSeason) HolidayDecorations.OFF else chosenDecorations ?: HolidayDecorations.FULL
        set(value) {
            chosenDecorations = value
            appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putString(KEY_DECORATIONS, value.name)?.apply()
        }

    /** Shows the Christmas greeting card on Translate during the season. */
    var showsGreetingCard: Boolean
        get() = if (!isChristmasSeason) false else chosenGreeting ?: true
        set(value) {
            chosenGreeting = value
            appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putBoolean(KEY_GREETING, value)?.apply()
        }

    /** Shows the festive Christmas opening screen during the season. */
    var showsFestiveSplash: Boolean
        get() = chosenSplash ?: true
        set(value) {
            chosenSplash = value
            appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putBoolean(KEY_SPLASH, value)?.apply()
        }

    val palette: Palette
        get() = if (isMoonlit) Palettes.ChristmasNight else when (theme) {
            AppThemeId.IVORY -> Palettes.Ivory
            AppThemeId.MIDNIGHT -> Palettes.Midnight
            AppThemeId.INDIGO -> Palettes.Indigo
            AppThemeId.HIGHLAND -> Palettes.Highland
            AppThemeId.CHRISTMAS -> Palettes.Christmas
            AppThemeId.CHRISTMAS_NIGHT -> Palettes.ChristmasNight
            AppThemeId.SYSTEM -> if (systemIsDark) Palettes.Midnight else Palettes.Ivory
        }
}

/**
 * Colour tokens every screen reads. The names are kept from the first design so screens
 * keep compiling; the values come from the theme in use, so changing it recolours the app.
 */
object PortalColors {
    private val p get() = ThemeStore.palette

    val IsDark get() = p.isDark
    val Canvas get() = p.bg
    val CanvasMid get() = p.bg2
    val CanvasHigh get() = p.bg3
    val Surface get() = p.card

    /** Main action colour (ink on Ivory, gold on the dark themes). */
    val Cyan get() = p.primary
    val CyanDark get() = p.primaryLight
    val OnPrimary get() = p.onPrimary
    /** Hibiscus red. */
    val Pink get() = p.secondary
    val Purple get() = p.tertiary
    /** Hornbill gold. */
    val Yellow get() = p.accent
    val Green get() = p.success
    val Blue get() = p.tertiary
    val Red get() = p.error
    /** Text for destructive actions. */
    val Danger get() = p.error

    val TextPrimary get() = p.ink
    val TextSecondary get() = p.ink.copy(alpha = 0.84f)
    val TextMuted get() = p.ink.copy(alpha = p.mutedAlpha)
    val TextFaint get() = p.ink.copy(alpha = p.mutedAlpha - 0.16f)

    val GlassFill get() = p.card
    val GlassBorder get() = p.border
    // Camera and conversation stay dark in every theme (Midnight hornbill colours).
    val ImmersiveCanvas = Color(0xFF12151F)
    val ImmersiveAccent = Color(0xFFE0A73A)
    val ImmersiveOnAccent = Color(0xFF12151F)
    val ImmersiveYellow = Color(0xFFE0A73A)
    val ImmersiveGreen = Color(0xFF7FC79B)
    val ImmersiveRed = Color(0xFFF0707A)
    /** Locked-in laser colour on the camera. */
    val ImmersiveMint = Color(0xFF8FE3C0)

    /** Faint ink wash for inputs and chips. */
    val Wash get() = p.ink.copy(alpha = if (p.isDark) 0.07f else 0.045f)
}
