package com.zomitranslator.app.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.screens.learn.rememberReduceMotion
import com.zomitranslator.app.ui.theme.HolidayDecorations
import com.zomitranslator.app.ui.theme.PortalColors
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.sin

/** Bulb colours: berry red, star gold, pine green and warm white, as on iPhone. */
private val BulbColors = listOf(
    Color(0xFFD23B45),
    Color(0xFFE6B34A),
    Color(0xFF3E9A62),
    Color(0xFFFFF3DC),
)

/** A string of lights hanging across the top of the screen. Decorative only. */
@Composable
fun HolidayGarland(modifier: Modifier = Modifier, height: Dp = 22.dp) {
    val reduceMotion = rememberReduceMotion()
    val phase = if (reduceMotion) {
        0f
    } else {
        val transition = rememberInfiniteTransition(label = "garland")
        val value by transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(2400, easing = LinearEasing), RepeatMode.Restart),
            label = "twinkle",
        )
        value
    }
    val wire = PortalColors.TextPrimary.copy(alpha = 0.35f)
    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clearAndSetSemantics { },
    ) {
        drawGarland(phase, wire, twinkle = !reduceMotion)
    }
}

private fun DrawScope.drawGarland(phase: Float, wire: Color, twinkle: Boolean) {
    val spacing = 34.dp.toPx()
    val segments = max(3, (size.width / (spacing * 3)).toInt())
    val segWidth = size.width / segments
    val top = 2.dp.toPx()
    val sag = size.height * 0.32f
    val path = Path().apply {
        moveTo(0f, top)
        for (i in 0 until segments) {
            val x0 = i * segWidth
            quadraticTo(x0 + segWidth / 2f, top + sag * 2f, x0 + segWidth, top)
        }
    }
    drawPath(path, wire, style = Stroke(width = 1.2.dp.toPx()))

    val bulbsPerSeg = 3
    var index = 0
    for (i in 0 until segments) {
        for (b in 1..bulbsPerSeg) {
            val t = b / (bulbsPerSeg + 1f)
            val x0 = i * segWidth
            // Point on the quadratic curve.
            val x = x0 + segWidth * t
            val y = top + 4f * sag * t * (1 - t)
            val color = BulbColors[index % BulbColors.size]
            val brightness = if (twinkle) {
                0.55f + 0.45f * ((sin((phase * 2f * PI + index * 1.7)).toFloat() + 1f) / 2f)
            } else {
                1f
            }
            val r = 3.6.dp.toPx()
            // Subtle halo, then the bulb and its cap.
            drawCircle(color.copy(alpha = 0.22f * brightness), radius = r * 2.2f, center = Offset(x, y + r))
            drawCircle(color.copy(alpha = brightness), radius = r, center = Offset(x, y + r))
            drawRect(
                wire,
                topLeft = Offset(x - r * 0.45f, y - r * 0.4f),
                size = androidx.compose.ui.geometry.Size(r * 0.9f, r * 0.7f),
            )
            index++
        }
    }
}

/** A small Christmas tree with a gold star, sized for the top bar. */
@Composable
fun HolidayTree(modifier: Modifier = Modifier, size: Dp = 22.dp) {
    val pine = Color(0xFF2E7A4F)
    val pineDark = Color(0xFF1F5A3A)
    val trunk = Color(0xFF7A4E2D)
    val star = Color(0xFFE6B34A)
    Canvas(
        modifier = modifier
            .size(size)
            .semantics { contentDescription = tr("Christmas tree") },
    ) {
        val w = this.size.width
        val h = this.size.height
        fun tier(topY: Float, bottomY: Float, halfWidth: Float, color: Color) {
            val p = Path().apply {
                moveTo(w / 2f, topY)
                lineTo(w / 2f + halfWidth, bottomY)
                lineTo(w / 2f - halfWidth, bottomY)
                close()
            }
            drawPath(p, color)
        }
        drawRect(trunk, topLeft = Offset(w * 0.44f, h * 0.8f), size = androidx.compose.ui.geometry.Size(w * 0.12f, h * 0.16f))
        tier(h * 0.38f, h * 0.82f, w * 0.42f, pineDark)
        tier(h * 0.22f, h * 0.62f, w * 0.32f, pine)
        tier(h * 0.1f, h * 0.42f, w * 0.22f, pine)
        drawCircle(star, radius = w * 0.08f, center = Offset(w / 2f, h * 0.1f))
        drawCircle(Color(0xFFD23B45), radius = w * 0.045f, center = Offset(w * 0.38f, h * 0.55f))
        drawCircle(Color(0xFFE6B34A), radius = w * 0.045f, center = Offset(w * 0.62f, h * 0.7f))
    }
}

private data class Flake(val x: Float, val speed: Float, val size: Float, val drift: Float, val offset: Float)

/** Gentle snow over the screen. Ignores touches; hidden when animations are off. */
@Composable
fun SnowfallOverlay(modifier: Modifier = Modifier, count: Int = 36) {
    val reduceMotion = rememberReduceMotion()
    if (reduceMotion) return
    val flakes = remember(count) {
        val rnd = java.util.Random(7)
        List(count) {
            Flake(
                x = rnd.nextFloat(),
                speed = 0.55f + rnd.nextFloat() * 0.6f,
                size = 1.4f + rnd.nextFloat() * 2.2f,
                drift = 6f + rnd.nextFloat() * 14f,
                offset = rnd.nextFloat(),
            )
        }
    }
    val transition = rememberInfiniteTransition(label = "snow")
    val time by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(14000, easing = LinearEasing), RepeatMode.Restart),
        label = "fall",
    )
    val flakeColor = if (PortalColors.IsDark) Color.White.copy(alpha = 0.75f) else Color(0xFF9FB4C8).copy(alpha = 0.55f)
    Canvas(modifier = modifier.fillMaxSize().clearAndSetSemantics { }) {
        flakes.forEach { f ->
            val progress = ((time * f.speed * 2f) + f.offset) % 1f
            val y = progress * (size.height + 20f) - 10f
            val x = f.x * size.width + sin(progress * 2f * PI.toFloat() * 2f + f.offset * 6f) * f.drift.dp.toPx() * 0.5f
            drawCircle(flakeColor, radius = f.size.dp.toPx(), center = Offset(x, y))
        }
    }
}

/** A small scene in Settings › Appearance showing what the chosen decorations look like. */
@Composable
fun ChristmasPreviewCard(decorations: HolidayDecorations, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(20.dp)
    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .height(140.dp)
            .clip(shape)
            .background(
                Brush.verticalGradient(listOf(Color(0xFF0E2419), Color(0xFF183A29))),
                shape,
            )
            .border(1.dp, PortalColors.GlassBorder, shape),
    ) {
        if (decorations.showsTreeAndSnow) SnowfallOverlay(count = 18)
        Column(Modifier.fillMaxSize()) {
            if (decorations.showsLights) HolidayGarland(height = 20.dp)
            Box(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Column {
                    Text(
                        text = "Merry Christmas",
                        color = Color(0xFFF6EBD2),
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = when (decorations) {
                            HolidayDecorations.FULL -> tr("Lights, tree and snow")
                            HolidayDecorations.LIGHTS -> tr("Lights only")
                            HolidayDecorations.OFF -> tr("Decorations are off")
                        },
                        color = Color(0xFFF6EBD2).copy(alpha = 0.7f),
                        fontSize = 13.sp,
                    )
                }
            }
        }
        if (decorations.showsTreeAndSnow) {
            HolidayTree(
                size = 56.dp,
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 18.dp, bottom = 14.dp),
            )
        }
    }
}
