package com.zomitranslator.app.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.input.pointer.pointerInput
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.screens.learn.rememberReduceMotion
import com.zomitranslator.app.ui.theme.HolidayDecorations
import com.zomitranslator.app.ui.theme.PortalColors
import com.zomitranslator.app.ui.theme.ThemeStore
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.sin

/** Bulb colours: berry red, star gold, pine green and warm white, as on iPhone. */
private val BulbColors = listOf(
    Color(0xFFC8323F),
    Color(0xFFD9A441),
    Color(0xFF2E8556),
    Color(0xFFFFE7B8),
    Color(0xFF5E86C9),
)

/** Seconds for one on-off blink of a bulb, as on iPhone. */
private const val BLINK_PERIOD = 1.65f

/** Whole blink cycles in one animation loop: a multiple of the colour count, so the loop is seamless. */
private const val BLINK_LOOP_CYCLES = 30

/**
 * Colourful chase: bulbs blink in three groups one after another with a short
 * smooth fade, and each bulb takes the next colour while it is dark, so colours
 * travel along the string. [beat] counts blink cycles.
 */
private fun blink(beat: Float, index: Int): Pair<Float, Color> {
    val b = beat - (index % 3) / 3f
    val wave = 0.5f + 0.5f * sin(b * 2f * PI.toFloat())
    val s = ((wave - 0.3f) * 2.6f).coerceIn(0f, 1f)
    val glow = 0.1f + 0.9f * s * s * (3f - 2f * s)
    val cycle = kotlin.math.floor(b + 0.25f).toInt()
    val n = BulbColors.size
    val colorIndex = ((index + cycle) % n + n) % n
    return glow to BulbColors[colorIndex]
}

/** Blink beat that runs for ever, or null when animations are off. */
@Composable
private fun rememberBlinkBeat(): Float? {
    if (rememberReduceMotion()) return null
    val transition = rememberInfiniteTransition(label = "blink")
    val value by transition.animateFloat(
        initialValue = 0f,
        targetValue = BLINK_LOOP_CYCLES.toFloat(),
        animationSpec = infiniteRepeatable(
            tween((BLINK_PERIOD * BLINK_LOOP_CYCLES * 1000).toInt(), easing = LinearEasing),
            RepeatMode.Restart,
        ),
        label = "beat",
    )
    return value
}

/** A string of lights hanging across the top of the screen, blinking in colour. Decorative only. */
@Composable
fun HolidayGarland(modifier: Modifier = Modifier, height: Dp = 22.dp) {
    val beat = rememberBlinkBeat()
    val wire = PortalColors.TextPrimary.copy(alpha = if (PortalColors.IsDark) 0.30f else 0.28f)
    val moonlit = ThemeStore.isMoonlit
    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clearAndSetSemantics { },
    ) {
        drawGarland(beat, wire, moonlit)
    }
}

private fun DrawScope.drawGarland(beat: Float?, wire: Color, moonlit: Boolean) {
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
    drawPath(path, wire, style = Stroke(width = 1.dp.toPx()))

    val bulbsPerSeg = 4
    val bloomStrength = when {
        moonlit -> 0.7f
        PortalColors.IsDark -> 0.42f
        else -> 0.26f
    }
    val bloomScale = if (moonlit) 4.4f else 3.2f
    var index = 0
    for (i in 0 until segments) {
        for (b in 1..bulbsPerSeg) {
            val t = b / (bulbsPerSeg + 1f)
            val x0 = i * segWidth
            // Point on the quadratic curve.
            val x = x0 + segWidth * t
            val y = top + 4f * sag * t * (1 - t)
            val (brightness, color) = if (beat != null) blink(beat, index) else 1f to BulbColors[index % BulbColors.size]
            val r = 2.8.dp.toPx()
            val center = Offset(x, y + r * 1.2f)
            // Soft bloom, then the bulb and its cap.
            drawCircle(
                Brush.radialGradient(
                    listOf(color.copy(alpha = bloomStrength * brightness), color.copy(alpha = 0f)),
                    center = center,
                    radius = r * bloomScale,
                ),
                radius = r * bloomScale,
                center = center,
            )
            drawCircle(color.copy(alpha = 0.3f + 0.7f * brightness), radius = r, center = center)
            drawCircle(Color.White.copy(alpha = 0.55f * brightness), radius = r * 0.32f, center = Offset(center.x - r * 0.3f, center.y - r * 0.3f))
            drawRect(
                wire,
                topLeft = Offset(x - r * 0.45f, y - r * 0.4f),
                size = androidx.compose.ui.geometry.Size(r * 0.9f, r * 0.7f),
            )
            index++
        }
    }
}

/**
 * A small Christmas tree with blinking lights and a gold star. Tapping it turns
 * the room lights off (moonlit Christmas night) and on again; the Appearance
 * preview passes [interactive] = false.
 */
@Composable
fun HolidayTree(modifier: Modifier = Modifier, size: Dp = 22.dp, interactive: Boolean = true) {
    val pine = Color(0xFF1F6B47)
    val pineDark = Color(0xFF14492F)
    val pineLight = Color(0xFF2F8A5C)
    val trunk = Color(0xFF7A4E2D)
    val star = Color(0xFFD9A441)
    val beat = rememberBlinkBeat()
    val haptics = LocalHapticFeedback.current
    val moonlit = interactive && ThemeStore.isMoonlit
    val label = tr("Christmas tree")
    val action = if (ThemeStore.lightsOff) tr("Turn the lights on") else tr("Turn the lights off")
    val base = if (interactive) {
        modifier
            .sizeIn(minWidth = 44.dp, minHeight = 44.dp)
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClickLabel = action, role = Role.Button) {
                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                ThemeStore.lightsOff = !ThemeStore.lightsOff
            }
            .semantics { contentDescription = label }
    } else {
        modifier.semantics { contentDescription = label }
    }
    Box(base, contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.size(size)) {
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
            tier(h * 0.42f, h * 0.84f, w * 0.44f, pineDark)
            tier(h * 0.30f, h * 0.68f, w * 0.36f, pine)
            tier(h * 0.19f, h * 0.52f, w * 0.28f, pine)
            tier(h * 0.10f, h * 0.36f, w * 0.19f, pineLight)
            // Spiral of colourful lights, blinking like the string.
            val halo = if (moonlit) 0.075f else 0.05f
            for (i in 0 until 10) {
                val f = i / 9f
                val x = w * (0.5f + (0.08f + 0.30f * f) * sin(f * PI.toFloat() * 5f))
                val y = h * (0.22f + 0.58f * f)
                val (glow, color) = if (beat != null) {
                    blink(beat, i)
                } else {
                    1f to if (i % 2 == 0) Color(0xFFF3CD7A) else BulbColors[(i / 2) % BulbColors.size]
                }
                drawCircle(color.copy(alpha = (if (moonlit) 0.6f else 0.35f) * glow), radius = w * halo, center = Offset(x, y))
                drawCircle(color.copy(alpha = 0.4f + 0.6f * glow), radius = w * 0.022f, center = Offset(x, y))
            }
            listOf(
                Triple(0.40f, 0.40f, Color(0xFFC8323F)),
                Triple(0.62f, 0.52f, Color(0xFF5E86C9)),
                Triple(0.34f, 0.66f, Color(0xFFD9A441)),
                Triple(0.66f, 0.76f, Color(0xFFC8323F)),
                Triple(0.46f, 0.78f, Color(0xFF5E86C9)),
            ).forEach { (px, py, color) ->
                drawCircle(color, radius = w * 0.05f, center = Offset(w * px, h * py))
                drawCircle(Color.White.copy(alpha = 0.5f), radius = w * 0.016f, center = Offset(w * px - w * 0.015f, h * py - w * 0.015f))
            }
            drawCircle(star.copy(alpha = if (moonlit) 0.5f else 0.3f), radius = w * (if (moonlit) 0.2f else 0.15f), center = Offset(w / 2f, h * 0.09f))
            drawCircle(star, radius = w * 0.08f, center = Offset(w / 2f, h * 0.09f))
        }
    }
}

/**
 * A full moon that rises when the room lights are off, with a soft halo and a
 * faint wash of moonlight across the top. Ignores touches.
 */
@Composable
fun MoonlightOverlay(modifier: Modifier = Modifier) {
    val reduceMotion = rememberReduceMotion()
    var risen by remember { mutableStateOf(reduceMotion) }
    LaunchedEffect(Unit) { risen = true }
    val rise by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (risen) 1f else 0f,
        animationSpec = tween(if (reduceMotion) 0 else 1400),
        label = "moonRise",
    )
    val shimmer = if (reduceMotion) {
        1f
    } else {
        val transition = rememberInfiniteTransition(label = "moon")
        val v by transition.animateFloat(
            initialValue = 0.92f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(6000), RepeatMode.Reverse),
            label = "shimmer",
        )
        v
    }
    Canvas(modifier = modifier.fillMaxSize().clearAndSetSemantics { }) {
        val center = Offset(size.width * 0.66f, 64.dp.toPx() + (1f - rise) * 28.dp.toPx())
        val r = 26.dp.toPx()
        // Moonlight across the top of the screen.
        drawRect(
            Brush.radialGradient(
                listOf(Color(0xFFDDE6FF).copy(alpha = 0.14f * rise), Color(0x00DDE6FF)),
                center = Offset(size.width * 0.66f, 0f),
                radius = max(size.width, size.height) * 0.6f,
            ),
        )
        val halo = r * 3f * shimmer
        drawCircle(
            Brush.radialGradient(
                listOf(Color(0xFFFFF6DA).copy(alpha = 0.42f * rise), Color(0xFFE9EEFF).copy(alpha = 0.12f * rise), Color(0x00E9EEFF)),
                center = center,
                radius = halo,
            ),
            radius = halo,
            center = center,
        )
        drawCircle(
            Brush.radialGradient(
                listOf(Color(0xFFFFFCEF), Color(0xFFF4EBCB), Color(0xFFE2D6AE)),
                center = Offset(center.x - r * 0.3f, center.y - r * 0.3f),
                radius = r * 1.5f,
            ),
            radius = r,
            center = center,
            alpha = rise,
        )
        listOf(
            Triple(-0.32f, -0.18f, 0.30f), Triple(0.22f, -0.34f, 0.18f), Triple(0.30f, 0.18f, 0.26f),
            Triple(-0.12f, 0.36f, 0.16f), Triple(-0.42f, 0.22f, 0.12f), Triple(0.05f, 0.02f, 0.10f),
        ).forEach { (cx, cy, cs) ->
            drawCircle(
                Color(0xFFB9AE8E).copy(alpha = 0.32f * rise),
                radius = r * cs,
                center = Offset(center.x + r * cx, center.y + r * cy),
            )
        }
    }
}

private data class Flake(val x: Float, val speed: Float, val size: Float, val drift: Float, val offset: Float, val alpha: Float)

/** Gentle snow over the screen. Ignores touches; hidden when animations are off. */
@Composable
fun SnowfallOverlay(modifier: Modifier = Modifier, count: Int = 36) {
    val reduceMotion = rememberReduceMotion()
    if (reduceMotion) return
    val flakes = remember(count) {
        val rnd = java.util.Random(7)
        // Depth: many small, slow, faint flakes far away; a few larger ones close by.
        List(count) { i ->
            val layer = when {
                i < count * 0.55f -> 0
                i < count * 0.88f -> 1
                else -> 2
            }
            Flake(
                x = rnd.nextFloat(),
                speed = listOf(0.35f, 0.6f, 0.9f)[layer] + rnd.nextFloat() * 0.25f,
                size = listOf(0.9f, 1.7f, 2.9f)[layer] + rnd.nextFloat() * listOf(0.6f, 0.8f, 1.1f)[layer],
                drift = 5f + rnd.nextFloat() * 10f + layer * 3f,
                offset = rnd.nextFloat(),
                alpha = listOf(0.45f, 0.75f, 0.6f)[layer],
            )
        }
    }
    val transition = rememberInfiniteTransition(label = "snow")
    val time by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(20000, easing = LinearEasing), RepeatMode.Restart),
        label = "fall",
    )
    val flakeColor = if (PortalColors.IsDark) Color.White else Color(0xFFA9B8CC)
    Canvas(modifier = modifier.fillMaxSize().clearAndSetSemantics { }) {
        flakes.forEach { f ->
            val progress = ((time * f.speed * 2f) + f.offset) % 1f
            val y = progress * (size.height + 20f) - 10f
            val x = f.x * size.width + sin(progress * 2f * PI.toFloat() * 2f + f.offset * 6f) * f.drift.dp.toPx() * 0.5f
            drawCircle(flakeColor.copy(alpha = f.alpha), radius = f.size.dp.toPx(), center = Offset(x, y))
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
                if (PortalColors.IsDark) {
                    Brush.verticalGradient(listOf(Color(0xFF193B2A), Color(0xFF0F241A)))
                } else {
                    Brush.verticalGradient(listOf(Color.White, Color(0xFFF7F4EE)))
                },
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
                        text = tr("Merry Christmas"),
                        color = PortalColors.TextPrimary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = when (decorations) {
                            HolidayDecorations.FULL -> tr("Lights, tree and snow")
                            HolidayDecorations.LIGHTS -> tr("Lights only")
                            HolidayDecorations.OFF -> tr("Decorations are off")
                        },
                        color = PortalColors.TextSecondary,
                        fontSize = 13.sp,
                    )
                }
            }
        }
        if (decorations.showsTreeAndSnow) {
            HolidayTree(
                size = 56.dp,
                interactive = false,
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 18.dp, bottom = 14.dp),
            )
        }
    }
}

// MARK: - Greeting card

/** Seasonal greetings, in English until a fluent reviewer approves the Zomi wording. */
private val GreetingPhrases = listOf(
    "Merry Christmas",
    "Happy New Year",
    "Peace on earth",
    "God bless you",
    "Joy to the world",
)

/**
 * Seasonal card on Translate: a greeting and English phrases that translate into
 * Zomi in one tap. Mirrors ChristmasGreetingCard on iPhone.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChristmasGreetingCard(onPick: (String) -> Unit, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val haptics = LocalHapticFeedback.current
    val pine = if (PortalColors.IsDark) Color(0xFF7FC79B) else Color(0xFF1F6B47)
    val shape = RoundedCornerShape(18.dp)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Min)
            .background(PortalColors.Surface, shape)
            .border(1.dp, PortalColors.GlassBorder, shape)
            .clip(shape),
    ) {
        Box(Modifier.width(4.dp).fillMaxHeight().background(pine))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(start = 14.dp, end = 6.dp, top = 14.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = tr("Merry Christmas"),
                        color = PortalColors.TextPrimary,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = tr("Tap a greeting to translate it into Zomi."),
                        color = PortalColors.TextSecondary,
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                    )
                }
                Spacer(Modifier.width(8.dp))
                HolidayTree(size = 42.dp, modifier = Modifier.padding(top = 2.dp))
                IconButton(onClick = onClose, modifier = Modifier.size(44.dp)) {
                    Icon(
                        Icons.Filled.Close,
                        contentDescription = tr("Hide greeting card"),
                        tint = PortalColors.TextMuted,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }
            FlowRow(
                modifier = Modifier.padding(start = 14.dp, end = 12.dp, bottom = 14.dp, top = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                GreetingPhrases.forEach { phrase ->
                    Text(
                        text = phrase,
                        color = pine,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .heightIn(min = 36.dp)
                            .background(pine.copy(alpha = if (PortalColors.IsDark) 0.16f else 0.08f), RoundedCornerShape(50))
                            .border(1.dp, pine.copy(alpha = 0.28f), RoundedCornerShape(50))
                            .clickable {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onPick(phrase)
                            }
                            .padding(horizontal = 12.dp)
                            .padding(vertical = 8.dp),
                    )
                }
            }
        }
    }
}

// MARK: - Festive opening screen

/**
 * Short festive opening screen shown once at launch during the season: the
 * wordmark with garland, tree and snow. A tap skips it; with animations off it
 * is a still card that leaves sooner.
 */
@Composable
fun FestiveSplash(onFinish: () -> Unit) {
    val reduceMotion = rememberReduceMotion()
    LaunchedEffect(Unit) {
        delay(if (reduceMotion) 700L else 1500L)
        onFinish()
    }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PortalColors.Canvas)
            .pointerInput(Unit) { detectTapGestures { onFinish() } }
            .semantics { contentDescription = tr("Zomi Translator") },
    ) {
        if (ThemeStore.decorations.showsTreeAndSnow) SnowfallOverlay(count = 40)
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.align(Alignment.Center),
        ) {
            Text(
                text = "ZOMI",
                color = PortalColors.TextPrimary,
                fontSize = 46.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 6.sp,
            )
            Text(
                text = tr("Translator").uppercase(),
                color = PortalColors.TextSecondary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 4.sp,
            )
            if (ThemeStore.decorations.showsLights) {
                Spacer(Modifier.height(14.dp))
                Text(
                    text = tr("Merry Christmas"),
                    color = PortalColors.Yellow,
                    fontSize = 15.sp,
                    fontStyle = androidx.compose.ui.text.font.FontStyle.Italic,
                )
            }
        }
        if (ThemeStore.decorations.showsLights) {
            HolidayGarland(modifier = Modifier.align(Alignment.TopCenter), height = 30.dp)
        }
    }
}
