package com.zomitranslator.app.ui.screens.learn

import android.content.Context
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
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Church
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.FamilyRestroom
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.MedicalServices
import androidx.compose.material.icons.filled.Numbers
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.WavingHand
import androidx.compose.material.icons.filled.Park
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Park
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.LearnLibrary
import com.zomitranslator.app.data.PortalApi
import com.zomitranslator.app.data.Phrase
import com.zomitranslator.app.data.PhraseTopic
import com.zomitranslator.app.data.ResultSource
import com.zomitranslator.app.data.ServiceNoticeException
import com.zomitranslator.app.data.Speaker
import com.zomitranslator.app.data.TranslationResult
import com.zomitranslator.app.data.WordLimitException
import com.zomitranslator.app.data.hexColor
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.theme.HolidaySeason
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun topicIcon(id: String): ImageVector = when (id) {
    "greetings" -> Icons.Filled.WavingHand
    "church" -> Icons.Filled.Church
    "family" -> Icons.Filled.FamilyRestroom
    "travel" -> Icons.Filled.DirectionsBus
    "food" -> Icons.Filled.Restaurant
    "health" -> Icons.Filled.Favorite
    "numbers" -> Icons.Filled.Numbers
    "doctor" -> Icons.Filled.MedicalServices
    "school" -> Icons.Filled.School
    "government" -> Icons.Filled.AccountBalance
    "christmas" -> Icons.Filled.Park
    else -> Icons.AutoMirrored.Filled.Chat
}

/** Phrasebook topics: greetings, church, family, travel and more. The Christmas
 *  pack shows only during the season, December 1 to January 6. */
@Composable
fun PhrasebookScreen(onBack: () -> Unit, onOpenTopic: (String) -> Unit) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val topics = remember { LearnLibrary.phraseTopics(context).filter { it.id != "christmas" || HolidaySeason.isChristmas() } }

    LearnPage(title = tr("Phrasebook"), onBack = onBack) {
        Text(
            tr("Everyday phrases for church, the clinic, school and more."),
            color = PortalColors.TextMuted,
            fontSize = 15.sp,
            lineHeight = 21.sp,
            modifier = Modifier.padding(start = 4.dp, bottom = 14.dp),
        )
        topics.forEach { topic ->
            val color = Color(hexColor(topic.color))
            // The Christmas pack tracks practise instead of verified Zomi,
            // which awaits a fluent reviewer.
            val subtitle = if (topic.id == "christmas") {
                tr("%d of %d practised").format(PhraseProgress.seenCount(context, topic), topic.phrases.size)
            } else {
                tr("%d of %d phrases verified").format(topic.verifiedCount, topic.phrases.size)
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 10.dp)
                    .heightIn(min = 72.dp)
                    .background(PortalColors.GlassFill, RoundedCornerShape(20.dp))
                    .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(20.dp))
                    .clickable(role = Role.Button) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onOpenTopic(topic.id)
                    }
                    .semantics(mergeDescendants = true) { contentDescription = "${tr(topic.name)}, $subtitle" }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
            ) {
                IconTile(topicIcon(topic.id), color)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(tr(topic.name), color = PortalColors.TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    if (topic.blurb.isNotBlank()) {
                        Text(tr(topic.blurb), color = PortalColors.TextMuted, fontSize = 13.sp, lineHeight = 18.sp)
                    }
                    Text(subtitle, color = color, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 2.dp))
                }
                Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = PortalColors.TextFaint)
            }
        }
    }
}

private sealed interface PhraseState {
    data object Loading : PhraseState
    data class Done(val result: TranslationResult) : PhraseState
    data class Failed(val message: String) : PhraseState
}

/**
 * One phrasebook topic. Phrases with Zomi from the trusted glossary show as
 * Verified; the rest are translated on request through the same
 * verified-first engine as the Translate tab, and labelled by their source.
 */
@Composable
fun PhraseTopicScreen(id: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val topic = remember(id) { LearnLibrary.phraseTopics(context).firstOrNull { it.id == id } }
    val states = remember(id) { mutableStateMapOf<String, PhraseState>() }

    fun translate(phrase: Phrase) {
        states[phrase.id] = PhraseState.Loading
        scope.launch {
            val next = try {
                val result = withContext(Dispatchers.IO) {
                    PortalApi.streamTranslation(
                        token = AuthManager.accessToken(),
                        anonymousId = AuthManager.anonymousId(),
                        text = phrase.english,
                        sourceLanguage = "english",
                        targetLanguage = "zomi",
                        onDelta = {},
                    )
                }
                PhraseState.Done(result)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: WordLimitException) {
                PhraseState.Failed(tr(e.message.orEmpty()))
            } catch (e: ServiceNoticeException) {
                PhraseState.Failed(tr(e.message.orEmpty()))
            } catch (e: Exception) {
                PhraseState.Failed(tr("That didn't work. Please try again."))
            }
            if (next is PhraseState.Done) PhraseProgress.markSeen(context, phrase.id)
            states[phrase.id] = next
        }
    }

    LearnPage(title = topic?.let { tr(it.name) } ?: tr("Phrasebook"), onBack = onBack) {
        if (topic == null) return@LearnPage
        val color = Color(hexColor(topic.color))
        topic.phrases.forEach { phrase ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 10.dp)
                    .background(PortalColors.GlassFill, RoundedCornerShape(18.dp))
                    .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(18.dp))
                    .padding(start = 16.dp, end = 4.dp, top = 12.dp, bottom = 12.dp),
            ) {
                Row(verticalAlignment = Alignment.Top) {
                    Text(
                        phrase.english,
                        color = PortalColors.TextSecondary,
                        fontSize = 15.sp,
                        lineHeight = 21.sp,
                        modifier = Modifier.weight(1f).padding(top = 10.dp),
                    )
                    IconButton(onClick = {
                        PhraseProgress.markSeen(context, phrase.id)
                        Speaker.speakEnglish(context, phrase.english)
                    }) {
                        Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = tr("Hear English"), tint = PortalColors.TextMuted)
                    }
                }
                val verified = phrase.zomi?.takeIf { it.isNotBlank() }
                LaunchedEffect(verified) { if (verified != null) PhraseProgress.markSeen(context, phrase.id) }
                val state = states[phrase.id]
                Column(Modifier.padding(end = 12.dp)) {
                    when {
                        verified != null -> ZomiLine(verified, ResultSource.VERIFIED)
                        state is PhraseState.Done -> ZomiLine(state.result.text, state.result.source)
                        state is PhraseState.Loading -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = 44.dp)) {
                            CircularProgressIndicator(color = color, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(10.dp))
                            Text(tr("Translating…"), color = PortalColors.TextMuted, fontSize = 13.sp)
                        }
                        state is PhraseState.Failed -> Column {
                            Text(state.message, color = PortalColors.Red, fontSize = 13.sp, lineHeight = 18.sp)
                            TextButton(onClick = { translate(phrase) }, modifier = Modifier.heightIn(min = 44.dp)) {
                                Text(tr("Try again"), color = color, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                        else -> TextButton(onClick = { translate(phrase) }, modifier = Modifier.heightIn(min = 44.dp)) {
                            Icon(Icons.Filled.Translate, contentDescription = null, tint = color, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(tr("Show in Zomi"), color = color, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ZomiLine(text: String, source: ResultSource) {
    Column(Modifier.padding(top = 4.dp)) {
        Text(text, color = PortalColors.TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Medium, lineHeight = 24.sp)
        Spacer(Modifier.height(8.dp))
        SourceBadge(source)
    }
}

/** Remembers which phrasebook phrases the person has practised (heard or revealed). */
object PhraseProgress {
    private const val PREFS = "phrasebook_progress"
    private const val KEY = "seen"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** How many of the topic's phrases have been practised on this device. */
    fun seenCount(context: Context, topic: PhraseTopic): Int =
        prefs(context).getStringSet(KEY, emptySet())?.count { it.startsWith("${topic.id}-") } ?: 0

    fun markSeen(context: Context, phraseId: String) {
        val prefs = prefs(context)
        prefs.edit().putStringSet(KEY, prefs.getStringSet(KEY, emptySet()).orEmpty() + phraseId).apply()
    }
}
