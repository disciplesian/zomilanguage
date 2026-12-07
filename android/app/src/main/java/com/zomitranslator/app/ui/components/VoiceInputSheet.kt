package com.zomitranslator.app.ui.components

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.draw.scale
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
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zomitranslator.app.data.SpeechRecorder
import com.zomitranslator.app.data.VoiceState
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.screens.learn.rememberReduceMotion
import com.zomitranslator.app.ui.theme.PortalColors

/**
 * Speak instead of typing. Opens listening straight away; the finished text
 * goes to [onFinal] and the sheet closes, so translation starts when you stop.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VoiceInputSheet(
    zomi: Boolean,
    onFinal: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val reduceMotion = rememberReduceMotion()
    val recorder = remember { SpeechRecorder(context.applicationContext, scope) }
    val state by recorder.state.collectAsStateWithLifecycle()
    val transcript by recorder.transcript.collectAsStateWithLifecycle()
    val level by recorder.level.collectAsStateWithLifecycle()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var denied by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        recorder.onFinal = { text ->
            onFinal(text)
            onDismiss()
        }
        onDispose { recorder.cancel() }
    }

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        denied = !granted
        if (granted) recorder.start(zomi)
    }

    fun begin() {
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            denied = false
            recorder.start(zomi)
        } else {
            permission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    LaunchedEffect(Unit) { begin() }

    val listening = state == VoiceState.Listening
    val pulse by animateFloatAsState(
        targetValue = if (listening && !reduceMotion) 0.9f + level * 0.35f else 0.9f,
        animationSpec = tween(80),
        label = "voice-level",
    )

    ModalBottomSheet(
        onDismissRequest = {
            recorder.cancel()
            onDismiss()
        },
        sheetState = sheetState,
        containerColor = PortalColors.Surface,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(24.dp),
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 24.dp)
                .padding(bottom = 24.dp),
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    if (zomi) tr("Speak in Zomi") else tr("Speak in English"),
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (zomi) {
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(tr("Zomi speech is new"), color = PortalColors.Yellow, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        Spacer(Modifier.size(6.dp))
                        Text(
                            "Beta",
                            color = Color(0xFF0B1020),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .background(PortalColors.Yellow, CircleShape)
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        )
                    }
                }
            }

            Box(contentAlignment = Alignment.Center, modifier = Modifier.size(150.dp)) {
                Box(
                    Modifier
                        .size(150.dp)
                        .border(1.dp, PortalColors.GlassBorder, CircleShape),
                )
                Box(
                    Modifier
                        .size(150.dp)
                        .scale(pulse)
                        .background(PortalColors.Cyan.copy(alpha = 0.14f), CircleShape),
                )
                Icon(Icons.Filled.GraphicEq, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(40.dp))
            }

            Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxWidth().heightIn(min = 90.dp)) {
                val failure = (state as? VoiceState.Failed)?.code ?: if (denied) "mic_denied" else null
                when {
                    failure != null -> Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            failureMessage(failure),
                            color = PortalColors.TextSecondary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                        )
                        if (failure == "mic_denied") {
                            Spacer(Modifier.height(12.dp))
                            Text(
                                tr("Open Settings"),
                                color = Color(0xFF0B1020),
                                fontSize = 16.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .heightIn(min = 44.dp)
                                    .background(PortalColors.Cyan, CircleShape)
                                    .clickable {
                                        context.startActivity(
                                            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
                                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                                        )
                                    }
                                    .padding(horizontal = 22.dp, vertical = 12.dp),
                            )
                        }
                    }
                    transcript.isNotEmpty() -> Text(
                        transcript,
                        color = PortalColors.TextPrimary,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Medium,
                        lineHeight = 28.sp,
                        textAlign = TextAlign.Center,
                    )
                    state == VoiceState.Processing -> CircularProgressIndicator(color = PortalColors.Cyan, strokeWidth = 3.dp, modifier = Modifier.size(28.dp))
                    else -> Text(tr("Tap the microphone and speak"), color = PortalColors.TextMuted, fontSize = 15.sp, textAlign = TextAlign.Center)
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(18.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    tr("Cancel"),
                    color = PortalColors.TextPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .widthIn(min = 110.dp)
                        .background(PortalColors.GlassFill, RoundedCornerShape(24.dp))
                        .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(24.dp))
                        .clickable {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            recorder.cancel()
                            onDismiss()
                        }
                        .padding(vertical = 14.dp, horizontal = 20.dp),
                )
                val busy = state == VoiceState.Processing
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(72.dp)
                        .background(Brush.linearGradient(listOf(PortalColors.Cyan, PortalColors.Purple)), CircleShape)
                        .clickable(enabled = !busy) {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            if (listening) recorder.stop() else begin()
                        }
                        .semantics { contentDescription = if (listening) tr("Stop") else tr("Speak") },
                ) {
                    Icon(
                        if (listening) Icons.Filled.Stop else Icons.Filled.Mic,
                        contentDescription = null,
                        tint = Color(0xFF0B1020),
                        modifier = Modifier.size(30.dp),
                    )
                }
            }
        }
    }
}

private fun failureMessage(code: String): String = when (code) {
    "mic_denied" -> tr("Microphone access is off. Turn it on in Settings.")
    "no_speech" -> tr("Nothing was heard. Try again, a little closer to the phone.")
    "rate_limited" -> tr("You've tried a lot just now. Please wait a minute.")
    "blocked" -> tr("This device can't use translation right now.")
    else -> tr("That didn't work. Please try again.")
}
