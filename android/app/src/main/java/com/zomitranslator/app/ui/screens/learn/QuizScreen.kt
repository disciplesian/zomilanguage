package com.zomitranslator.app.ui.screens.learn

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.School
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.LearnLibrary
import com.zomitranslator.app.data.LearnStore
import com.zomitranslator.app.data.QuizDirection
import com.zomitranslator.app.data.hexColor
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.theme.PortalColors

/** 10 questions, 4 choices each, alternating Zomi → English and English → Zomi. */
@Composable
fun QuizScreen(topic: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val reduce = rememberReduceMotion()

    val topicInfo = remember(topic) { LearnLibrary.topics(context).firstOrNull { it.id == topic } }
    val accent = topicInfo?.let { Color(hexColor(it.color)) } ?: PortalColors.Pink
    var round by remember { mutableIntStateOf(0) }
    val questions = remember(topic, round) {
        val pool = LearnLibrary.pool(context)
        val words = if (topic == "all") pool else LearnLibrary.words(context, topic).ifEmpty { pool }
        LearnLibrary.quiz(words, pool)
    }
    var index by remember(round) { mutableIntStateOf(0) }
    var picked by remember(round) { mutableStateOf<String?>(null) }
    val correctIds = remember(round) { mutableStateListOf<String>() }
    val wrongIds = remember(round) { mutableStateListOf<String>() }
    var finished by remember(round) { mutableStateOf(false) }

    LearnPage(title = topicInfo?.let { tr(it.label) } ?: tr("Quiz"), onBack = onBack) {
        if (finished || questions.isEmpty()) {
            val total = questions.size
            val score = correctIds.size
            val great = total > 0 && score * 100 >= total * 80
            EndState(
                icon = if (great) Icons.Filled.EmojiEvents else Icons.Filled.School,
                color = if (great) PortalColors.Yellow else PortalColors.Cyan,
                title = if (great) tr("Excellent!") else tr("Good practice!"),
                body = tr("+%d points. Words you missed come back in your flashcards.").format(score + 5),
                primary = tr("Done") to onBack,
                secondary = tr("New quiz") to { round++ },
                extra = {
                    Text("$score/$total", color = accent, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                },
            )
            return@LearnPage
        }

        val q = questions[index]
        Text(
            tr("Question %d of %d").format(index + 1, questions.size),
            color = PortalColors.TextMuted,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
        )
        Spacer(Modifier.height(8.dp))
        ProgressTrack(index / questions.size.toFloat(), accent)
        Spacer(Modifier.height(24.dp))
        Text(
            if (q.direction == QuizDirection.TO_ENGLISH) tr("What does this mean in English?") else tr("How do you say this in Zomi?"),
            color = PortalColors.TextMuted,
            fontSize = 15.sp,
            modifier = Modifier.fillMaxWidth(),
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            q.prompt,
            color = PortalColors.TextPrimary,
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            lineHeight = 28.sp,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(24.dp))

        q.options.forEach { option ->
            val isAnswer = option == q.answer
            val state = when {
                picked == null -> 0
                isAnswer -> 1
                option == picked -> 2
                else -> 3
            }
            val target = when (state) {
                1 -> PortalColors.Green
                2 -> PortalColors.Red
                else -> PortalColors.GlassBorder
            }
            val border by animateColorAsState(target, animationSpec = tween(if (reduce) 0 else 250), label = "opt")
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 10.dp)
                    .heightIn(min = 56.dp)
                    .background(
                        when (state) {
                            1 -> PortalColors.Green.copy(alpha = 0.12f)
                            2 -> PortalColors.Red.copy(alpha = 0.12f)
                            else -> PortalColors.GlassFill
                        },
                        RoundedCornerShape(16.dp),
                    )
                    .border(1.dp, border, RoundedCornerShape(16.dp))
                    .clickable(enabled = picked == null, role = Role.Button) {
                        picked = option
                        if (isAnswer) {
                            correctIds += q.word.id
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        } else {
                            wrongIds += q.word.id
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        }
                    }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
            ) {
                Text(
                    option,
                    color = if (state == 3) PortalColors.TextFaint else PortalColors.TextPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.weight(1f),
                )
                when (state) {
                    1 -> Icon(Icons.Filled.CheckCircle, contentDescription = tr("Correct"), tint = PortalColors.Green, modifier = Modifier.size(22.dp))
                    2 -> Icon(Icons.Filled.Cancel, contentDescription = tr("Wrong"), tint = PortalColors.Red, modifier = Modifier.size(22.dp))
                    else -> Spacer(Modifier.width(22.dp))
                }
            }
        }

        if (picked != null) {
            Spacer(Modifier.height(8.dp))
            val last = index == questions.size - 1
            LearnButton(
                if (last) tr("See results") else tr("Next"),
                icon = Icons.AutoMirrored.Filled.ArrowForward,
                color = accent,
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    if (last) {
                        LearnStore.recordQuiz(correctIds.toList(), wrongIds.toList(), questions.size)
                        finished = true
                    } else {
                        index++
                        picked = null
                    }
                },
            )
        }
    }
}
