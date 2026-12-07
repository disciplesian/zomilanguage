package com.zomitranslator.app.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.Density
import androidx.core.view.WindowCompat

/** Largest text size the layouts follow from the phone's setting. */
private const val MAX_FONT_SCALE = 1.3f

/** Applies the theme picked in Settings › Appearance (no dynamic colour). */
@Composable
fun AppTheme(content: @Composable () -> Unit) {
    ThemeStore.systemIsDark = isSystemInDarkTheme()
    val p = ThemeStore.palette
    val scheme = if (p.isDark) {
        darkColorScheme(
            primary = p.primary, onPrimary = p.onPrimary,
            secondary = p.secondary, onSecondary = p.onPrimary,
            tertiary = p.accent, onTertiary = p.bg,
            background = p.bg, onBackground = p.ink,
            surface = p.card, onSurface = p.ink,
            surfaceVariant = p.bg2, onSurfaceVariant = p.ink.copy(alpha = 0.84f),
            surfaceContainer = p.card, surfaceContainerHigh = p.bg3,
            error = p.error, onError = p.onPrimary,
            outline = p.border, outlineVariant = p.border,
        )
    } else {
        lightColorScheme(
            primary = p.primary, onPrimary = p.onPrimary,
            secondary = p.secondary, onSecondary = p.card,
            tertiary = p.accent, onTertiary = p.card,
            background = p.bg, onBackground = p.ink,
            surface = p.card, onSurface = p.ink,
            surfaceVariant = p.bg2, onSurfaceVariant = p.ink.copy(alpha = 0.84f),
            surfaceContainer = p.card, surfaceContainerHigh = p.bg2,
            error = p.error, onError = p.card,
            outline = p.border, outlineVariant = p.border,
        )
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !p.isDark
                isAppearanceLightNavigationBars = !p.isDark
            }
        }
    }

    val density = LocalDensity.current
    val capped = if (density.fontScale > MAX_FONT_SCALE) Density(density.density, MAX_FONT_SCALE) else density
    CompositionLocalProvider(LocalDensity provides capped) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
