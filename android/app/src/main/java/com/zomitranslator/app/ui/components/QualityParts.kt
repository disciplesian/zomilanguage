package com.zomitranslator.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Contrast
import androidx.compose.material.icons.filled.DownloadDone
import androidx.compose.material.icons.filled.PanTool
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.screens.ConfidenceLevel
import com.zomitranslator.app.ui.theme.PortalColors

/** "High confidence · checked with the Zomi dictionary" above a result. */
@Composable
fun ConfidencePill(level: ConfidenceLevel, modifier: Modifier = Modifier) {
    val color = when (level) {
        ConfidenceLevel.VERIFIED, ConfidenceLevel.HIGH_CHECKED, ConfidenceLevel.HIGH -> PortalColors.Green
        ConfidenceLevel.MEDIUM -> PortalColors.Yellow
        ConfidenceLevel.LOW -> PortalColors.Red
        ConfidenceLevel.SAVED -> PortalColors.TextMuted
    }
    val icon = when (level) {
        ConfidenceLevel.VERIFIED, ConfidenceLevel.HIGH_CHECKED, ConfidenceLevel.HIGH -> Icons.Filled.CheckCircle
        ConfidenceLevel.MEDIUM -> Icons.Filled.Contrast
        ConfidenceLevel.LOW -> Icons.Filled.Warning
        ConfidenceLevel.SAVED -> Icons.Filled.DownloadDone
    }
    val label = tr(level.title)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .background(color.copy(alpha = 0.12f), RoundedCornerShape(50))
            .padding(horizontal = 10.dp, vertical = 5.dp)
            .semantics(mergeDescendants = true) { contentDescription = label },
    ) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
        Spacer(Modifier.size(6.dp))
        Text(label, color = color, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

/** Words of a result that are headwords of the verified dictionary, once each. */
fun verifiedWordsIn(text: String, zomi: Boolean): List<String> {
    val seen = HashSet<String>()
    return text.split(Regex("\\s+"))
        .map { it.trim { c -> !c.isLetterOrDigit() } }
        .filter { DictionaryRepository.isVerifiedWord(it, zomi) && seen.add(it.lowercase()) }
}

/** The result with verified words underlined in green; tapping one opens it in the dictionary. */
fun underlinedResult(text: String, zomi: Boolean, onWord: (String) -> Unit): AnnotatedString = buildAnnotatedString {
    val style = TextLinkStyles(
        style = SpanStyle(
            textDecoration = TextDecoration.Underline,
            color = PortalColors.TextPrimary,
        ),
    )
    Regex("\\S+|\\s+").findAll(text).forEach { match ->
        val token = match.value
        if (token.isBlank()) {
            append(token)
            return@forEach
        }
        val start = token.indexOfFirst { it.isLetterOrDigit() }
        val end = token.indexOfLast { it.isLetterOrDigit() }
        if (start < 0) {
            append(token)
            return@forEach
        }
        val core = token.substring(start, end + 1)
        if (DictionaryRepository.isVerifiedWord(core, zomi)) {
            append(token.substring(0, start))
            withLink(LinkAnnotation.Clickable(tag = core, styles = style) { onWord(core) }) {
                pushStyle(SpanStyle(background = PortalColors.Green.copy(alpha = 0.10f)))
                append(core)
                pop()
            }
            append(token.substring(end + 1))
        } else {
            append(token)
        }
    }
}

/** "3 verified words" under a result. */
@Composable
fun VerifiedWordsLine(count: Int, modifier: Modifier = Modifier) {
    val label = if (count == 1) tr("1 verified word") else String.format(tr("%d verified words"), count)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.semantics(mergeDescendants = true) {
            contentDescription = "$label. ${tr("Underlined words open in the dictionary")}"
        },
    ) {
        Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = PortalColors.Green, modifier = Modifier.size(14.dp))
        Spacer(Modifier.size(6.dp))
        Text(label, color = PortalColors.Green, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

/** Gentle note under a low-confidence result. */
@Composable
fun LowConfidenceNote(modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(PortalColors.Yellow.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
            .padding(12.dp),
    ) {
        Icon(Icons.Filled.PanTool, contentDescription = null, tint = PortalColors.Yellow, modifier = Modifier.size(16.dp))
        Spacer(Modifier.size(10.dp))
        Text(
            tr("This one may not be exact. Please double-check it with a fluent speaker, or suggest a better translation below."),
            color = PortalColors.TextSecondary,
            fontSize = 13.sp,
            lineHeight = 18.sp,
        )
    }
}

/** "Other ways to say it": tap a row to use that translation instead. */
@Composable
fun OtherWaysList(alternatives: List<String>, onPick: (String) -> Unit, modifier: Modifier = Modifier) {
    val haptics = LocalHapticFeedback.current
    Column(modifier) {
        Text(tr("Other ways to say it"), color = PortalColors.TextPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.size(8.dp))
        Column(
            Modifier
                .fillMaxWidth()
                .background(PortalColors.Surface, RoundedCornerShape(14.dp))
                .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(14.dp)),
        ) {
            alternatives.forEachIndexed { index, alternative ->
                if (index > 0) HorizontalDivider(color = PortalColors.GlassBorder)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clickable(onClickLabel = tr("Use this translation")) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onPick(alternative)
                        }
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Text(alternative, color = PortalColors.TextPrimary, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = PortalColors.TextMuted)
                }
            }
        }
    }
}
