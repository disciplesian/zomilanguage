package com.zomitranslator.app.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.SaveAlt
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.HistoryItem
import com.zomitranslator.app.data.HistoryRepository
import com.zomitranslator.app.data.PortalApi
import com.zomitranslator.app.data.ResultSource
import com.zomitranslator.app.data.ServiceNoticeException
import com.zomitranslator.app.data.Speaker
import com.zomitranslator.app.data.SpeechRecorder
import com.zomitranslator.app.data.VoiceState
import com.zomitranslator.app.data.WordLimitException
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.screens.learn.rememberReduceMotion
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class SideState(
    /** What this side's person said. */
    val heard: String = "",
    /** The other person's words, translated for whoever reads this half. */
    val incoming: String = "",
    val incomingSource: ResultSource? = null,
    val busy: Boolean = false,
    val error: String? = null,
)

private enum class Side { Top, Bottom }

/**
 * Face-to-face conversation. The screen splits in two, the top half turned
 * to face the other person. Each person taps their microphone and speaks;
 * the translation appears in large text on the other half and English is
 * read aloud.
 */
@Composable
fun ConversationScreen(onClose: () -> Unit) {
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        ConversationContent(onClose)
    }
}

@Composable
private fun ConversationContent(onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val reduceMotion = rememberReduceMotion()
    val recorder = remember { SpeechRecorder(context.applicationContext, scope) }
    val voiceState by recorder.state.collectAsStateWithLifecycle()
    val level by recorder.level.collectAsStateWithLifecycle()
    val transcript by recorder.transcript.collectAsStateWithLifecycle()

    var bottomSpeaksZomi by remember { mutableStateOf(true) }
    var top by remember { mutableStateOf(SideState()) }
    var bottom by remember { mutableStateOf(SideState()) }
    var activeSide by remember { mutableStateOf<Side?>(null) }
    var pendingSide by remember { mutableStateOf<Side?>(null) }
    var savedNote by remember { mutableStateOf(false) }

    fun languageOf(side: Side): String {
        val bottomLang = if (bottomSpeaksZomi) "zomi" else "english"
        val topLang = if (bottomSpeaksZomi) "english" else "zomi"
        return if (side == Side.Bottom) bottomLang else topLang
    }

    fun update(side: Side, change: (SideState) -> SideState) {
        if (side == Side.Top) top = change(top) else bottom = change(bottom)
    }

    fun other(side: Side) = if (side == Side.Top) Side.Bottom else Side.Top

    fun translateHeard(side: Side, text: String) {
        val from = languageOf(side)
        val to = if (from == "zomi") "english" else "zomi"
        val reader = other(side)
        update(side) { it.copy(heard = text, error = null) }
        update(reader) { it.copy(busy = true, error = null) }
        scope.launch {
            try {
                // Verified dictionary first: single words answer instantly and offline.
                val instant = DictionaryRepository.instantTranslation(text, from == "zomi")
                val (translated, source) = if (instant != null) {
                    instant.first to ResultSource.VERIFIED
                } else {
                    val result = withContext(Dispatchers.IO) {
                        PortalApi.streamTranslation(
                            token = AuthManager.accessToken(),
                            anonymousId = AuthManager.anonymousId(),
                            text = text,
                            sourceLanguage = from,
                            targetLanguage = to,
                            onDelta = {},
                            onConnecting = {},
                            onUsage = {},
                        )
                    }
                    result.text to result.source
                }
                update(reader) { it.copy(incoming = translated, incomingSource = source, busy = false, error = null) }
                if (to == "english") Speaker.speakEnglish(context, translated)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val message = when (e) {
                    is WordLimitException -> tr("Free today: you've used your words. Sign in for unlimited translation.")
                    is ServiceNoticeException -> e.message?.takeIf { it.isNotBlank() } ?: tr("That didn't work. Please try again.")
                    else -> tr("That didn't work. Please try again.")
                }
                update(reader) { it.copy(busy = false) }
                update(side) { it.copy(error = message) }
            }
        }
    }

    fun startListening(side: Side) {
        Speaker.stop()
        activeSide = side
        update(side) { it.copy(heard = "", error = null) }
        recorder.onFinal = { text ->
            activeSide = null
            translateHeard(side, text)
        }
        recorder.start(zomi = languageOf(side) == "zomi")
    }

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val side = pendingSide
        pendingSide = null
        if (granted && side != null) {
            startListening(side)
        } else if (side != null) {
            update(side) { it.copy(error = tr("Microphone access is off. Turn it on in Settings.")) }
        }
    }

    fun onMic(side: Side) {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        if (activeSide == side && voiceState == VoiceState.Listening) {
            recorder.stop()
            return
        }
        recorder.cancel()
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (granted) startListening(side) else {
            pendingSide = side
            permission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    // A failed listen shows on the side that spoke.
    LaunchedEffect(voiceState) {
        val failed = voiceState as? VoiceState.Failed ?: return@LaunchedEffect
        val side = activeSide ?: return@LaunchedEffect
        activeSide = null
        val message = when (failed.code) {
            "mic_denied" -> tr("Microphone access is off. Turn it on in Settings.")
            "no_speech" -> tr("Nothing was heard. Try again, a little closer to the phone.")
            "rate_limited" -> tr("You've tried a lot just now. Please wait a minute.")
            "blocked" -> tr("This device can't use translation right now.")
            else -> tr("That didn't work. Please try again.")
        }
        update(side) { it.copy(error = message) }
    }

    LaunchedEffect(savedNote) {
        if (savedNote) {
            delay(1600)
            savedNote = false
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            recorder.cancel()
            Speaker.stop()
        }
    }

    fun saveExchange() {
        val bottomLang = languageOf(Side.Bottom)
        val topLang = languageOf(Side.Top)
        var saved = false
        if (bottom.heard.isNotEmpty() && top.incoming.isNotEmpty()) {
            HistoryRepository.save(HistoryItem(sourceText = bottom.heard, translatedText = top.incoming, sourceLanguage = bottomLang, targetLanguage = topLang))
            saved = true
        }
        if (top.heard.isNotEmpty() && bottom.incoming.isNotEmpty()) {
            HistoryRepository.save(HistoryItem(sourceText = top.heard, translatedText = bottom.incoming, sourceLanguage = topLang, targetLanguage = bottomLang))
            saved = true
        }
        if (saved) {
            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
            savedNote = true
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PortalColors.ImmersiveCanvas),
    ) {
        Column(Modifier.fillMaxSize().systemBarsPadding()) {
            HalfPane(
                language = languageOf(Side.Top),
                state = top,
                listening = activeSide == Side.Top && voiceState == VoiceState.Listening,
                processing = activeSide == Side.Top && voiceState == VoiceState.Processing,
                live = if (activeSide == Side.Top) transcript else "",
                level = level,
                reduceMotion = reduceMotion,
                onMic = { onMic(Side.Top) },
                modifier = Modifier.weight(1f).rotate(180f),
            )

            Row(
                horizontalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PortalColors.ImmersiveCanvas)
                    .padding(vertical = 10.dp),
            ) {
                RoundAction(Icons.Filled.Close, tr("Close"), filled = false) {
                    recorder.cancel()
                    onClose()
                }
                RoundAction(Icons.Filled.SwapVert, tr("Swap languages"), filled = true) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    recorder.cancel()
                    activeSide = null
                    bottomSpeaksZomi = !bottomSpeaksZomi
                    top = SideState()
                    bottom = SideState()
                }
                RoundAction(Icons.Filled.SaveAlt, tr("Save to history"), filled = false) { saveExchange() }
            }

            HalfPane(
                language = languageOf(Side.Bottom),
                state = bottom,
                listening = activeSide == Side.Bottom && voiceState == VoiceState.Listening,
                processing = activeSide == Side.Bottom && voiceState == VoiceState.Processing,
                live = if (activeSide == Side.Bottom) transcript else "",
                level = level,
                reduceMotion = reduceMotion,
                onMic = { onMic(Side.Bottom) },
                modifier = Modifier.weight(1f),
            )
        }

        AnimatedVisibility(
            visible = savedNote,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.BottomCenter).systemBarsPadding().padding(bottom = 120.dp),
        ) {
            Text(
                tr("Saved to history"),
                color = PortalColors.ImmersiveOnAccent,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .background(PortalColors.ImmersiveGreen, CircleShape)
                    .padding(horizontal = 18.dp, vertical = 10.dp),
            )
        }
    }
}

@Composable
private fun HalfPane(
    language: String,
    state: SideState,
    listening: Boolean,
    processing: Boolean,
    live: String,
    level: Float,
    reduceMotion: Boolean,
    onMic: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isZomi = language == "zomi"
    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color(0xFF1A1E2B), Color(0xFF232838)))),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.fillMaxSize().padding(top = 18.dp, bottom = 20.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (isZomi) "ZOMI" else "ENGLISH",
                    color = if (isZomi) PortalColors.ImmersiveAccent else PortalColors.ImmersiveGreen,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 0.5.sp,
                )
                if (isZomi) {
                    Spacer(Modifier.size(8.dp))
                    Text(
                        "Beta",
                        color = PortalColors.ImmersiveOnAccent,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .background(PortalColors.ImmersiveYellow, CircleShape)
                            .padding(horizontal = 7.dp, vertical = 2.dp),
                    )
                }
            }
            Spacer(Modifier.height(12.dp))
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 24.dp),
            ) {
                PaneText(state, live, listening, processing, isZomi)
            }
            MicButton(listening = listening, busy = processing, level = level, reduceMotion = reduceMotion, onClick = onMic)
        }
    }
}

@Composable
private fun ColumnScope.PaneText(state: SideState, live: String, listening: Boolean, processing: Boolean, isZomi: Boolean) {
    val error = state.error
    when {
        listening || processing -> Text(
            live.ifEmpty { tr("Tap the microphone and speak") },
            color = Color.White.copy(alpha = if (live.isEmpty()) 0.55f else 0.85f),
            fontSize = 17.sp,
            lineHeight = 24.sp,
            textAlign = TextAlign.Center,
        )
        state.busy -> CircularProgressIndicator(color = PortalColors.ImmersiveAccent, strokeWidth = 3.dp, modifier = Modifier.size(28.dp))
        error != null -> Text(error, color = PortalColors.ImmersiveYellow, fontSize = 15.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center)
        state.incoming.isNotEmpty() -> {
            Text(
                state.incoming,
                color = Color.White,
                fontSize = 24.sp,
                lineHeight = 32.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
            )
            state.incomingSource?.let {
                Spacer(Modifier.height(10.dp))
                SourceBadge(it)
            }
        }
        state.heard.isNotEmpty() -> Text(
            state.heard,
            color = Color.White.copy(alpha = 0.75f),
            fontSize = 17.sp,
            lineHeight = 24.sp,
            textAlign = TextAlign.Center,
        )
        else -> Text(
            tr("Their words appear here in your language."),
            color = Color.White.copy(alpha = 0.55f),
            fontSize = 15.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = 320.dp),
        )
    }
    if (isZomi && state.heard.isNotEmpty() && state.incoming.isNotEmpty() && !listening) {
        Spacer(Modifier.height(14.dp))
        Text(
            state.heard,
            color = Color.White.copy(alpha = 0.6f),
            fontSize = 15.sp,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun MicButton(listening: Boolean, busy: Boolean, level: Float, reduceMotion: Boolean, onClick: () -> Unit) {
    val ring by animateFloatAsState(
        targetValue = if (listening && !reduceMotion) level else 0f,
        animationSpec = tween(90),
        label = "mic-ring",
    )
    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(100.dp)) {
        if (listening) {
            Box(
                Modifier
                    .size(72.dp + (26 * ring).dp)
                    .border(2.dp, PortalColors.ImmersiveRed.copy(alpha = 0.5f), CircleShape),
            )
        }
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(72.dp)
                .background(if (listening) PortalColors.ImmersiveRed else PortalColors.ImmersiveAccent, CircleShape)
                .clickable(enabled = !busy, onClick = onClick)
                .semantics { contentDescription = if (listening) tr("Stop") else tr("Speak") },
        ) {
            if (busy) {
                CircularProgressIndicator(color = PortalColors.ImmersiveOnAccent, strokeWidth = 3.dp, modifier = Modifier.size(26.dp))
            } else {
                Icon(
                    if (listening) Icons.Filled.Stop else Icons.Filled.Mic,
                    contentDescription = null,
                    tint = PortalColors.ImmersiveOnAccent,
                    modifier = Modifier.size(30.dp),
                )
            }
        }
    }
}

@Composable
private fun RoundAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    filled: Boolean,
    onClick: () -> Unit,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(48.dp)
            .background(if (filled) PortalColors.ImmersiveAccent else Color.White.copy(alpha = 0.15f), CircleShape)
            .clickable(onClick = onClick)
            .semantics { contentDescription = label },
    ) {
        Icon(icon, contentDescription = null, tint = if (filled) PortalColors.ImmersiveOnAccent else Color.White, modifier = Modifier.size(22.dp))
    }
}
