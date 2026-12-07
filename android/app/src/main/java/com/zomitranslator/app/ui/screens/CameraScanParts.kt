package com.zomitranslator.app.ui.screens

import android.content.Context
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.screens.learn.rememberReduceMotion
import com.zomitranslator.app.ui.theme.PortalColors

/** How the camera turns a photo into a translation, as on iPhone. */
enum class ScanMode(val label: String, val hint: String) {
    /** Words and labels from the dictionary, sentences in full with the AI. */
    SMART("Smart", "Words use the dictionary. Sentences are translated in full."),
    /** Every line in full, in order. */
    TEXT("Text", "Every line is translated in full, in order."),
    /** Tap a word for its verified dictionary meaning. No AI, works offline. */
    DICTIONARY("Dictionary", "Tap any word for its dictionary meaning. Works offline.");

    companion object {
        private const val PREFS = "camera"
        private const val KEY = "scan_mode"

        fun load(context: Context): ScanMode =
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
                ?.let { runCatching { valueOf(it) }.getOrNull() } ?: SMART

        fun save(context: Context, mode: ScanMode) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, mode.name).apply()
        }
    }
}

/** Corner brackets with a laser line that sweeps while reading and turns mint once text is locked in. */
@Composable
fun ScanFrame(scanning: Boolean, locked: Boolean, modifier: Modifier = Modifier) {
    val reduceMotion = rememberReduceMotion()
    val transition = rememberInfiniteTransition(label = "scan")
    val sweep by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1700, easing = LinearEasing), RepeatMode.Reverse),
        label = "sweep",
    )
    val pulse by transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse),
        label = "pulse",
    )
    val bracket = if (locked) PortalColors.ImmersiveMint else Color.White.copy(alpha = 0.9f)
    val laser = if (locked) PortalColors.ImmersiveMint else PortalColors.ImmersiveAccent

    Canvas(modifier = modifier.clearAndSetSemantics { }) {
        val inset = 18.dp.toPx()
        val arm = 30.dp.toPx()
        val stroke = 3.dp.toPx()
        val l = inset
        val t = inset
        val r = size.width - inset
        val b = size.height - inset
        fun corner(x: Float, y: Float, dx: Float, dy: Float) {
            drawLine(bracket, Offset(x, y), Offset(x + dx * arm, y), stroke, StrokeCap.Round)
            drawLine(bracket, Offset(x, y), Offset(x, y + dy * arm), stroke, StrokeCap.Round)
        }
        corner(l, t, 1f, 1f)
        corner(r, t, -1f, 1f)
        corner(l, b, 1f, -1f)
        corner(r, b, -1f, -1f)

        if (scanning || locked) {
            val y = when {
                locked -> (t + b) / 2f
                reduceMotion -> (t + b) / 2f
                else -> t + (b - t) * sweep
            }
            val alpha = if (scanning && reduceMotion) pulse else 1f
            val laserStroke = 2.dp.toPx()
            // A short soft trail under the line, then the line itself.
            drawRect(
                Brush.verticalGradient(
                    listOf(Color.Transparent, laser.copy(alpha = 0.22f * alpha)),
                    startY = y - 26.dp.toPx(),
                    endY = y,
                ),
                topLeft = Offset(l + 6.dp.toPx(), y - 26.dp.toPx()),
                size = androidx.compose.ui.geometry.Size(r - l - 12.dp.toPx(), 26.dp.toPx()),
            )
            drawLine(
                laser.copy(alpha = alpha),
                Offset(l + 6.dp.toPx(), y),
                Offset(r - 6.dp.toPx(), y),
                laserStroke,
                StrokeCap.Round,
            )
        }
    }
}

/** Smart · Text · Dictionary. */
@Composable
fun ScanModePicker(mode: ScanMode, onChange: (ScanMode) -> Unit) {
    val haptics = LocalHapticFeedback.current
    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.background(Color.White.copy(alpha = 0.12f), RoundedCornerShape(50)).padding(4.dp),
    ) {
        ScanMode.entries.forEach { option ->
            val selected = option == mode
            Text(
                tr(option.label),
                color = if (selected) PortalColors.ImmersiveOnAccent else Color.White,
                fontSize = 13.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                modifier = Modifier
                    .heightIn(min = 34.dp)
                    .background(if (selected) PortalColors.ImmersiveAccent else Color.Transparent, RoundedCornerShape(50))
                    .clickable(role = Role.RadioButton) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onChange(option)
                    }
                    .semantics { this.selected = selected }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

/** Splits a line into words, dropping punctuation. */
fun scanWords(line: String): List<String> =
    line.split(Regex("\\s+"))
        .map { it.trim { ch -> !ch.isLetterOrDigit() && ch != '\'' && ch != '-' } }
        .filter { it.isNotEmpty() }

/** Verified dictionary meanings for one word, on the device. Tries both directions,
 *  since a sign can mix both languages. */
fun scanMeanings(word: String, zomiToEnglish: Boolean): List<String>? {
    DictionaryRepository.instantTranslation(word, zomiToEnglish)?.let { return listOf(it.first) + it.second }
    DictionaryRepository.instantTranslation(word, !zomiToEnglish)?.let { return listOf(it.first) + it.second }
    return null
}

/** Dictionary mode: each word on the line is a chip; tapping one shows its meaning. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DictionaryWordChips(
    line: String,
    zomiToEnglish: Boolean,
    selectedWord: String?,
    onSelect: (String?) -> Unit,
) {
    val haptics = LocalHapticFeedback.current
    Column {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            scanWords(line).forEach { word ->
                val selected = word == selectedWord
                Text(
                    word,
                    color = if (selected) PortalColors.ImmersiveOnAccent else Color.White,
                    fontSize = 15.sp,
                    modifier = Modifier
                        .heightIn(min = 36.dp)
                        .background(
                            if (selected) PortalColors.ImmersiveAccent else Color.White.copy(alpha = 0.08f),
                            RoundedCornerShape(10.dp),
                        )
                        .border(1.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(10.dp))
                        .clickable(role = Role.Button) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onSelect(if (selected) null else word)
                        }
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                )
            }
        }
        val word = selectedWord
        if (word != null && word in scanWords(line)) {
            Spacer(Modifier.height(8.dp))
            val meanings = scanMeanings(word, zomiToEnglish)
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(Color.White.copy(alpha = 0.06f), RoundedCornerShape(12.dp))
                    .padding(12.dp),
            ) {
                if (meanings == null) {
                    Text(
                        tr("This word isn't in the dictionary yet. Switch to Smart or Text to translate the whole line."),
                        color = Color.White.copy(alpha = 0.7f),
                        fontSize = 14.sp,
                        lineHeight = 20.sp,
                    )
                } else {
                    Column {
                        Text(meanings.first(), color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                        if (meanings.size > 1) {
                            Text(
                                meanings.drop(1).take(4).joinToString(", "),
                                color = Color.White.copy(alpha = 0.65f),
                                fontSize = 13.sp,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(tr("Verified"), color = PortalColors.ImmersiveGreen, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}
