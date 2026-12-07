package com.zomitranslator.app.ui.screens.learn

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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Quiz
import androidx.compose.material.icons.filled.Style
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zomitranslator.app.data.LearnLibrary
import com.zomitranslator.app.data.LearnRules
import com.zomitranslator.app.data.LearnStore
import com.zomitranslator.app.data.ResultSource
import com.zomitranslator.app.data.Speaker
import com.zomitranslator.app.data.WordOfDay
import com.zomitranslator.app.data.hexColor
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.theme.PortalColors
import java.util.Calendar
import java.util.Locale

/** Routes inside the Learn tab. "all" practises every word. */
object LearnRoutes {
    const val HOME = "learn"
    const val CARDS = "learn_cards/{topic}"
    const val QUIZ = "learn_quiz/{topic}"
    const val PHRASEBOOK = "learn_phrasebook"
    const val PHRASES = "learn_phrases/{id}"
    fun cards(topic: String = "all") = "learn_cards/$topic"
    fun quiz(topic: String = "all") = "learn_quiz/$topic"
    fun phrases(id: String) = "learn_phrases/$id"
}

/**
 * Learn home: word of the day, streak and today's points, then flashcards,
 * quiz and phrasebook, and practice by topic. Progress lives on the phone and
 * follows the account when signed in.
 */
@Composable
fun LearnScreen(onOpen: (String) -> Unit) {
    val context = LocalContext.current
    val progress by LearnStore.progress.collectAsStateWithLifecycle()
    val today by LearnStore.today.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { LearnStore.refreshDay() }

    val word = remember(today) { WordOfDay.word(context) }
    val pool = remember { LearnLibrary.pool(context) }
    val topics = remember { LearnLibrary.topics(context) }
    val phraseTopics = remember { LearnLibrary.phraseTopics(context) }

    val streak = LearnStore.streak(progress, today)
    val todayXp = LearnStore.todayXp(progress, today)
    val learned = LearnStore.learnedCount(progress)
    val due = remember(progress) { LearnLibrary.dueCount(pool, progress.cards, LearnRules.nowMs()) }
    val week = remember(today) { LearnRules.lastWeek() }

    LearnPage(title = tr("Learn"), onBack = null) {
        Text(
            tr("A few minutes a day builds your Zomi."),
            color = PortalColors.TextMuted,
            fontSize = 15.sp,
            lineHeight = 21.sp,
            modifier = Modifier.padding(start = 4.dp, bottom = 12.dp),
        )

        // Word of the day
        if (word != null) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.linearGradient(listOf(PortalColors.Cyan.copy(alpha = 0.16f), PortalColors.Purple.copy(alpha = 0.10f))),
                        RoundedCornerShape(20.dp),
                    )
                    .border(1.dp, PortalColors.Cyan.copy(alpha = 0.3f), RoundedCornerShape(20.dp))
                    .padding(20.dp),
            ) {
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(tr("Word of the day"), color = PortalColors.Cyan, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        Spacer(Modifier.weight(1f))
                        SourceBadge(ResultSource.VERIFIED)
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(word.zomi, color = PortalColors.TextPrimary, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(word.english, color = PortalColors.TextSecondary, fontSize = 17.sp)
                            word.pos?.takeIf { it.isNotBlank() }?.let {
                                Text(it, color = PortalColors.TextFaint, fontSize = 13.sp, modifier = Modifier.padding(top = 2.dp))
                            }
                        }
                        IconButton(onClick = { Speaker.speakEnglish(context, word.english) }) {
                            Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = tr("Hear English"), tint = PortalColors.Cyan)
                        }
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
        }

        // Streak and today's goal
        GlassCard {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconTile(Icons.Filled.LocalFireDepartment, if (streak > 0) PortalColors.Yellow else PortalColors.TextFaint)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            tr("%d-day streak").format(streak),
                            color = PortalColors.TextPrimary,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            tr("Practised %d of the last 7 days").format(week.count { (progress.days[LearnRules.localDay(it)] ?: 0) > 0 }),
                            color = PortalColors.TextMuted,
                            fontSize = 13.sp,
                        )
                    }
                }
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    week.forEach { millis ->
                        val done = (progress.days[LearnRules.localDay(millis)] ?: 0) > 0
                        val isToday = LearnRules.localDay(millis) == today
                        val letter = Calendar.getInstance().apply { timeInMillis = millis }
                            .getDisplayName(Calendar.DAY_OF_WEEK, Calendar.SHORT, Locale.getDefault())
                            ?.take(1).orEmpty()
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(32.dp)
                                    .background(if (done) PortalColors.Yellow else Color.White.copy(alpha = 0.06f), CircleShape)
                                    .border(
                                        1.dp,
                                        if (isToday) PortalColors.Yellow.copy(alpha = 0.8f) else Color.White.copy(alpha = 0.1f),
                                        CircleShape,
                                    ),
                            ) {
                                if (done) Icon(Icons.Filled.Check, contentDescription = null, tint = PortalColors.Canvas, modifier = Modifier.size(16.dp))
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(letter, color = if (isToday) PortalColors.TextPrimary else PortalColors.TextFaint, fontSize = 12.sp)
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
                Row {
                    Text(
                        tr("%d of %d points today").format(minOf(todayXp, 9999), LearnRules.DAILY_GOAL_XP),
                        color = PortalColors.TextSecondary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Spacer(Modifier.weight(1f))
                    Text(
                        tr("%d of %d learned").format(learned, pool.size),
                        color = PortalColors.TextMuted,
                        fontSize = 13.sp,
                    )
                }
                Spacer(Modifier.height(8.dp))
                ProgressTrack(todayXp / LearnRules.DAILY_GOAL_XP.toFloat(), PortalColors.Green)
            }
        }

        SectionTitle(tr("Practise"))
        ActionRow(Icons.Filled.Style, PortalColors.Cyan, tr("Flashcards"), tr("%d due").format(due)) { onOpen(LearnRoutes.cards()) }
        Spacer(Modifier.height(10.dp))
        ActionRow(Icons.Filled.Quiz, PortalColors.Pink, tr("Quiz"), tr("10 questions")) { onOpen(LearnRoutes.quiz()) }
        Spacer(Modifier.height(10.dp))
        ActionRow(Icons.AutoMirrored.Filled.MenuBook, PortalColors.Yellow, tr("Phrasebook"), tr("%d topics").format(phraseTopics.size)) {
            onOpen(LearnRoutes.PHRASEBOOK)
        }

        if (topics.isNotEmpty()) {
            SectionTitle(tr("Practise by topic"))
            topics.forEach { topic ->
                val color = Color(hexColor(topic.color))
                val count = pool.count { it.topic == topic.id }
                if (count == 0) return@forEach
                GlassCard(modifier = Modifier.padding(bottom = 10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(12.dp).background(color, CircleShape))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(tr(topic.label), color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                            Text(tr("%d words").format(count), color = PortalColors.TextMuted, fontSize = 13.sp)
                        }
                        IconButton(onClick = { onOpen(LearnRoutes.cards(topic.id)) }) {
                            Icon(Icons.Filled.Style, contentDescription = "${tr("Flashcards")}: ${tr(topic.label)}", tint = color)
                        }
                        if (count >= 4) {
                            IconButton(onClick = { onOpen(LearnRoutes.quiz(topic.id)) }) {
                                Icon(Icons.Filled.Quiz, contentDescription = "${tr("Quiz")}: ${tr(topic.label)}", tint = color)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ActionRow(icon: ImageVector, color: Color, title: String, subtitle: String, onClick: () -> Unit) {
    val haptics = LocalHapticFeedback.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .background(PortalColors.GlassFill, RoundedCornerShape(20.dp))
            .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(20.dp))
            .clickable(role = Role.Button) {
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onClick()
            }
            .semantics(mergeDescendants = true) { contentDescription = "$title, $subtitle" }
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        IconTile(icon, color)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, color = PortalColors.TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = PortalColors.TextMuted, fontSize = 13.sp)
        }
        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = PortalColors.TextFaint)
    }
}
