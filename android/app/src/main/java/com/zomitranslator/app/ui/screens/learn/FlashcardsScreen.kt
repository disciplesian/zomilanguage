package com.zomitranslator.app.ui.screens.learn

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.TaskAlt
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.LearnLibrary
import com.zomitranslator.app.data.LearnRules
import com.zomitranslator.app.data.LearnStore
import com.zomitranslator.app.data.LearnWord
import com.zomitranslator.app.data.Speaker
import com.zomitranslator.app.data.hexColor
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.theme.PortalColors

/**
 * Leitner flashcards: due cards first, then up to 10 new words. Tap the card
 * to flip it, then "Again" (comes back in 10 minutes) or "Knew it".
 */
@Composable
fun FlashcardsScreen(topic: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val reduce = rememberReduceMotion()

    val topicInfo = remember(topic) { LearnLibrary.topics(context).firstOrNull { it.id == topic } }
    val accent = topicInfo?.let { Color(hexColor(it.color)) } ?: PortalColors.Cyan
    var round by remember { mutableIntStateOf(0) }
    val session: List<LearnWord> = remember(topic, round) {
        val words = if (topic == "all") LearnLibrary.pool(context) else LearnLibrary.words(context, topic)
        LearnLibrary.cardSession(words, LearnStore.progress.value.cards, LearnRules.nowMs(), LearnRules.NEW_CARDS_PER_DAY)
    }
    var index by remember(round) { mutableIntStateOf(0) }
    var flipped by remember(round) { mutableStateOf(false) }
    var knew by remember(round) { mutableIntStateOf(0) }
    var missed by remember(round) { mutableIntStateOf(0) }
    var zomiFront by remember { mutableStateOf(true) }

    val title = topicInfo?.let { tr(it.label) } ?: tr("Flashcards")

    LearnPage(title = title, onBack = onBack) {
        when {
            session.isEmpty() -> EndState(
                icon = Icons.Filled.TaskAlt,
                color = PortalColors.Green,
                title = tr("All caught up"),
                body = tr("No cards are due right now. Come back later, or take a quiz."),
                primary = tr("Done") to onBack,
                secondary = null,
            )
            index >= session.size -> EndState(
                icon = Icons.Filled.TaskAlt,
                color = PortalColors.Green,
                title = tr("Well done!"),
                body = tr("You knew %d, and %d will come back soon.").format(knew, missed),
                primary = tr("Done") to onBack,
                secondary = tr("Practise again") to { round++ },
            )
            else -> {
                val word = session[index]
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        tr("Card %d of %d").format(index + 1, session.size),
                        color = PortalColors.TextMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(onClick = {
                        zomiFront = !zomiFront
                        flipped = false
                    }) {
                        Icon(Icons.Filled.SwapHoriz, contentDescription = tr("Swap languages"), tint = PortalColors.TextMuted)
                    }
                }
                ProgressTrack(index / session.size.toFloat(), accent)
                Spacer(Modifier.height(20.dp))

                val rotation by animateFloatAsState(
                    targetValue = if (flipped) 180f else 0f,
                    animationSpec = tween(if (reduce) 0 else 420),
                    label = "flip",
                )
                val showingBack = rotation > 90f
                val front = if (zomiFront) word.zomi else word.english
                val back = if (zomiFront) word.english else word.zomi
                val frontLabel = if (zomiFront) tr("Zomi") else tr("English")
                val backLabel = if (zomiFront) tr("English") else tr("Zomi")

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 260.dp)
                        .graphicsLayer {
                            rotationY = rotation
                            cameraDistance = 12f * density
                        }
                        .background(
                            Brush.linearGradient(
                                if (showingBack) listOf(accent.copy(alpha = 0.22f), PortalColors.Purple.copy(alpha = 0.14f))
                                else listOf(PortalColors.CanvasHigh, PortalColors.CanvasMid)
                            ),
                            RoundedCornerShape(24.dp),
                        )
                        .border(1.dp, if (showingBack) accent.copy(alpha = 0.5f) else PortalColors.GlassBorder, RoundedCornerShape(24.dp))
                        .clickable(role = Role.Button) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            flipped = !flipped
                        }
                        .semantics(mergeDescendants = true) {
                            contentDescription = if (flipped) "$frontLabel: $front. $backLabel: $back" else "$frontLabel: $front. ${tr("Tap to see the meaning")}"
                        }
                        .padding(24.dp),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.graphicsLayer { rotationY = if (showingBack) 180f else 0f },
                    ) {
                        Text(
                            if (showingBack) backLabel else frontLabel,
                            color = if (showingBack) accent else PortalColors.TextFaint,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Spacer(Modifier.height(12.dp))
                        Text(
                            if (showingBack) back else front,
                            color = PortalColors.TextPrimary,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center,
                            lineHeight = 28.sp,
                        )
                        if (showingBack && !word.pos.isNullOrBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(word.pos.orEmpty(), color = PortalColors.TextFaint, fontSize = 13.sp)
                        }
                        Spacer(Modifier.height(16.dp))
                        if (!showingBack) {
                            Text(tr("Tap to see the meaning"), color = PortalColors.TextFaint, fontSize = 13.sp)
                        } else {
                            IconButton(onClick = { Speaker.speakEnglish(context, word.english) }) {
                                Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = tr("Hear English"), tint = accent)
                            }
                        }
                    }
                }

                Spacer(Modifier.height(20.dp))
                if (!flipped) {
                    LearnButton(tr("Show meaning"), onClick = { flipped = true }, color = accent, modifier = Modifier.fillMaxWidth())
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        LearnButton(
                            tr("Again"),
                            icon = Icons.AutoMirrored.Filled.Undo,
                            color = PortalColors.Pink,
                            filled = false,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                LearnStore.recordReview(word.id, correct = false)
                                missed++
                                flipped = false
                                index++
                            },
                        )
                        LearnButton(
                            tr("Knew it"),
                            icon = Icons.Filled.Check,
                            color = PortalColors.Green,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                LearnStore.recordReview(word.id, correct = true)
                                knew++
                                flipped = false
                                index++
                            },
                        )
                    }
                }
            }
        }
    }
}

/** Finished or empty state with one or two buttons. */
@Composable
fun EndState(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: Color,
    title: String,
    body: String,
    primary: Pair<String, () -> Unit>,
    secondary: Pair<String, () -> Unit>?,
    extra: (@Composable () -> Unit)? = null,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier.fillMaxWidth().padding(top = 32.dp),
    ) {
        IconTile(icon, color, size = 72)
        Spacer(Modifier.height(16.dp))
        Text(title, color = PortalColors.TextPrimary, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        extra?.let {
            Spacer(Modifier.height(8.dp))
            it()
        }
        Spacer(Modifier.height(8.dp))
        Text(body, color = PortalColors.TextMuted, fontSize = 15.sp, lineHeight = 21.sp, textAlign = TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        if (secondary != null) {
            LearnButton(secondary.first, onClick = secondary.second, icon = Icons.Filled.Refresh, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(10.dp))
            LearnButton(primary.first, onClick = primary.second, filled = false, modifier = Modifier.fillMaxWidth())
        } else {
            LearnButton(primary.first, onClick = primary.second, modifier = Modifier.fillMaxWidth())
        }
    }
}
