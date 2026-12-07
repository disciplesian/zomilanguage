package com.zomitranslator.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density

private val PortalColorScheme = darkColorScheme(
    primary = PortalColors.Cyan,
    onPrimary = PortalColors.Canvas,
    secondary = PortalColors.Purple,
    onSecondary = PortalColors.TextPrimary,
    tertiary = PortalColors.Pink,
    onTertiary = PortalColors.TextPrimary,
    background = PortalColors.Canvas,
    onBackground = PortalColors.TextPrimary,
    surface = PortalColors.Surface,
    onSurface = PortalColors.TextPrimary,
    surfaceVariant = PortalColors.CanvasMid,
    onSurfaceVariant = PortalColors.TextSecondary,
    error = PortalColors.Red,
    onError = PortalColors.TextPrimary,
    outline = PortalColors.GlassBorder,
)

/** Largest text size the layouts follow from the phone's setting. */
private const val MAX_FONT_SCALE = 1.3f

/** The portal always uses its own dark identity — no dynamic color. */
@Composable
fun AppTheme(content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val capped = if (density.fontScale > MAX_FONT_SCALE) Density(density.density, MAX_FONT_SCALE) else density
    CompositionLocalProvider(LocalDensity provides capped) {
        MaterialTheme(
            colorScheme = PortalColorScheme,
            content = content,
        )
    }
}
