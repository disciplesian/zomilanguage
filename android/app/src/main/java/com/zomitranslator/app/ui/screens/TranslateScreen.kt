package com.zomitranslator.app.ui.screens

import android.content.Intent
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.EditNote
import com.zomitranslator.app.ui.components.AnnouncementBanner
import com.zomitranslator.app.ui.components.ChristmasGreetingCard
import com.zomitranslator.app.ui.components.SuggestTranslationSheet
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.RecordVoiceOver
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import com.zomitranslator.app.data.Speaker
import com.zomitranslator.app.ui.components.VoiceInputSheet
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.data.AuthManager
import androidx.compose.runtime.LaunchedEffect
import com.zomitranslator.app.data.TranslateInbox
import com.zomitranslator.app.ui.components.CoverageLine
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.components.ConfidencePill
import com.zomitranslator.app.ui.components.LowConfidenceNote
import com.zomitranslator.app.ui.components.OtherWaysList
import com.zomitranslator.app.ui.components.VerifiedWordsLine
import com.zomitranslator.app.ui.components.underlinedResult
import com.zomitranslator.app.ui.components.verifiedWordsIn
import com.zomitranslator.app.ui.components.TranslateButton
import com.zomitranslator.app.ui.components.rememberIsOnline
import com.zomitranslator.app.ui.theme.PortalColors
import com.zomitranslator.app.ui.theme.ThemeStore

/** Translate screen: dictionary words appear instantly as you type; sentences
 *  translate with the Translate button or the keyboard's Go key; pasted text
 *  translates at once. Wide screens show input and result side by side. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TranslateScreen(
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
    onOpen: (String) -> Unit = {},
    onLookup: (String) -> Unit = {},
    viewModel: TranslateViewModel = viewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val user by AuthManager.user.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val clipboard = LocalClipboardManager.current
    val haptics = LocalHapticFeedback.current
    val context = LocalContext.current
    val isOnline = rememberIsOnline()
    val pending by TranslateInbox.pending.collectAsStateWithLifecycle()

    // Text shared or selected in another app, or opened from the quick panel.
    LaunchedEffect(pending) {
        TranslateInbox.take()?.let { viewModel.receive(it) }
    }

    fun submit() {
        focusManager.clearFocus()
        viewModel.translateNow()
    }

    var showVoice by remember { mutableStateOf(false) }
    if (showVoice) {
        VoiceInputSheet(
            zomi = state.zomiToEnglish,
            onFinal = { text ->
                focusManager.clearFocus()
                viewModel.onPaste(text)
            },
            onDismiss = { showVoice = false },
        )
    }

    var showSuggest by remember { mutableStateOf(false) }
    if (showSuggest) {
        SuggestTranslationSheet(
            sourceText = state.input.trim(),
            translatedText = state.output,
            sourceLang = if (state.zomiToEnglish) "zomi" else "english",
            targetLang = if (state.zomiToEnglish) "english" else "zomi",
            onDismiss = { showSuggest = false },
        )
    }

    var swapTurns by remember { mutableFloatStateOf(0f) }
    val rotation by animateFloatAsState(swapTurns, label = "swap")

    val dismissOnScroll = remember(focusManager) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (available.y != 0f) focusManager.clearFocus()
                return Offset.Zero
            }
        }
    }

    fun copy() {
        clipboard.setText(AnnotatedString(state.output))
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        Toast.makeText(context, tr("Copied"), Toast.LENGTH_SHORT).show()
    }

    fun share() {
        val text = "${state.sourceLabel}: ${state.input.trim()}\n\n${state.targetLabel}: ${state.output}\n\nTranslated with Zomi Translator"
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
        context.startActivity(Intent.createChooser(intent, "Share translation"))
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .pointerInput(Unit) { detectTapGestures(onTap = { focusManager.clearFocus() }) },
    ) {
        val wide = maxWidth >= 600.dp
        Column(
            modifier = Modifier
                .fillMaxSize()
                .nestedScroll(dismissOnScroll)
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = if (wide) 32.dp else 16.dp)
                .padding(bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(modifier = Modifier.widthIn(max = 1100.dp).fillMaxWidth()) {
                Spacer(Modifier.height(12.dp))
                Text(
                    tr("Zomi Translator").ifEmpty { "Zomi Translator" },
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { heading() },
                )
                Text("Zomi \u21C4 English", color = PortalColors.TextMuted, fontSize = 15.sp)
                Spacer(Modifier.height(14.dp))

                if (!isOnline) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(PortalColors.Yellow.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                            .border(1.dp, PortalColors.Yellow.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                            .padding(12.dp),
                    ) {
                        Icon(Icons.Filled.WifiOff, contentDescription = null, tint = PortalColors.Yellow, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(10.dp))
                        Text(tr("Offline: dictionary words still work."), color = PortalColors.Yellow, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                    }
                    Spacer(Modifier.height(12.dp))
                }

                AnnouncementBanner()

                // Seasonal greeting card (December 1 to January 6).
                if (ThemeStore.isChristmasSeason && ThemeStore.showsGreetingCard && ThemeStore.decorations.showsLights) {
                    ChristmasGreetingCard(
                        onPick = { phrase ->
                            focusManager.clearFocus()
                            viewModel.onPaste(phrase)
                        },
                        onClose = { ThemeStore.showsGreetingCard = false },
                    )
                    Spacer(Modifier.height(12.dp))
                }

                // Language selector
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(PortalColors.Cyan.copy(alpha = 0.08f), RoundedCornerShape(18.dp))
                        .border(1.dp, PortalColors.Cyan.copy(alpha = 0.35f), RoundedCornerShape(18.dp))
                        .padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    LanguagePill(state.sourceLabel, highlighted = false, modifier = Modifier.weight(1f))
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(48.dp)
                            .background(PortalColors.Cyan, CircleShape)
                            .clickable {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                focusManager.clearFocus()
                                swapTurns += 180f
                                viewModel.swapDirection()
                            }
                            .semantics { contentDescription = tr("Swap languages") },
                    ) {
                        Icon(Icons.Filled.SwapHoriz, contentDescription = null, tint = PortalColors.OnPrimary, modifier = Modifier.rotate(rotation))
                    }
                    LanguagePill(state.targetLabel, highlighted = true, modifier = Modifier.weight(1f))
                }

                // Ways to translate: documents, camera and conversation, one tap away.
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    QuickTile(Icons.Filled.Description, tr("Documents"), Modifier.weight(1f)) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        focusManager.clearFocus()
                        onOpen("documents")
                    }
                    QuickTile(Icons.Filled.CameraAlt, tr("Camera"), Modifier.weight(1f)) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        focusManager.clearFocus()
                        onOpen("camera")
                    }
                    QuickTile(Icons.Filled.RecordVoiceOver, tr("Conversation"), Modifier.weight(1f)) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        focusManager.clearFocus()
                        onOpen("conversation")
                    }
                }

                Spacer(Modifier.height(12.dp))

                val inputCard: @Composable (Modifier) -> Unit = { m ->
                    GlassCard(modifier = m) {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(state.sourceLabel, color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                IconButton(onClick = {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    focusManager.clearFocus()
                                    showVoice = true
                                }) {
                                    Icon(Icons.Filled.Mic, contentDescription = tr("Speak"), tint = PortalColors.Cyan)
                                }
                                IconButton(onClick = {
                                    // Pasted text is complete, so it translates right away.
                                    clipboard.getText()?.text?.takeIf { it.isNotBlank() }?.let {
                                        focusManager.clearFocus()
                                        viewModel.onPaste(it)
                                    }
                                }) {
                                    Icon(Icons.Filled.ContentPaste, contentDescription = tr("Paste"), tint = PortalColors.TextSecondary)
                                }
                                if (state.input.isNotEmpty()) {
                                    IconButton(onClick = { viewModel.clear() }) {
                                        Icon(Icons.Filled.Cancel, contentDescription = tr("Clear"), tint = PortalColors.TextSecondary)
                                    }
                                }
                            }
                            Box {
                                if (state.input.isEmpty()) {
                                    Text(tr("Type or paste text"), color = PortalColors.TextFaint, fontSize = 18.sp)
                                }
                                BasicTextField(
                                    value = state.input,
                                    onValueChange = viewModel::onInputChange,
                                    textStyle = TextStyle(color = PortalColors.TextPrimary, fontSize = 18.sp, lineHeight = 26.sp),
                                    cursorBrush = SolidColor(PortalColors.Cyan),
                                    keyboardOptions = KeyboardOptions(
                                        capitalization = KeyboardCapitalization.None,
                                        autoCorrectEnabled = false,
                                        keyboardType = KeyboardType.Text,
                                        imeAction = ImeAction.Go,
                                    ),
                                    keyboardActions = KeyboardActions(onGo = { submit() }, onDone = { submit() }),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = if (wide) 180.dp else 96.dp)
                                        .testTag("translate_input")
                                        .semantics { contentDescription = "Text to translate from ${state.sourceLabel}" },
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            val limit = if (user == null) TranslateViewModel.GUEST_MAX_CHARS else TranslateViewModel.MAX_CHARS
                            Text("${state.input.length}/$limit", color = PortalColors.TextFaint, fontSize = 12.sp)
                        }
                    }
                }

                val translateButton: @Composable () -> Unit = {
                    AnimatedVisibility(state.input.isNotBlank() && (state.canTranslate || state.isTranslating)) {
                        Column {
                            Spacer(Modifier.height(12.dp))
                            TranslateButton(
                                enabled = state.canTranslate,
                                busy = state.isTranslating,
                                onClick = { submit() },
                            )
                        }
                    }
                }

                val outputCard: @Composable (Modifier) -> Unit = { m ->
                    GlassCard(modifier = m) {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(state.targetLabel, color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                val shownSource = state.source
                                if (shownSource == com.zomitranslator.app.data.ResultSource.AI && state.output.isNotEmpty() && state.error == null) {
                                    Spacer(Modifier.size(8.dp))
                                    SourceBadge(shownSource)
                                }
                                Spacer(Modifier.weight(1f))
                                val hasResult = state.output.isNotEmpty() && state.error == null && !state.isTranslating
                                if (hasResult) {
                                    if (state.zomiToEnglish) {
                                        IconButton(onClick = { Speaker.speakEnglish(context, state.output) }) {
                                            Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = tr("Hear English"), tint = PortalColors.TextSecondary)
                                        }
                                    }
                                    IconButton(onClick = {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        focusManager.clearFocus()
                                        showSuggest = true
                                    }) {
                                        Icon(Icons.Filled.EditNote, contentDescription = tr("Suggest a better translation"), tint = PortalColors.TextSecondary)
                                    }
                                    IconButton(onClick = { share() }) {
                                        Icon(Icons.Filled.Share, contentDescription = tr("Share"), tint = PortalColors.TextSecondary)
                                    }
                                    IconButton(onClick = { copy() }) {
                                        Icon(Icons.Filled.ContentCopy, contentDescription = tr("Copy"), tint = PortalColors.TextSecondary)
                                    }
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            Box(modifier = Modifier.heightIn(min = if (wide) 180.dp else 80.dp).fillMaxWidth()) {
                                when {
                                    state.error != null -> Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                                        Text(
                                            state.error ?: "",
                                            color = PortalColors.TextSecondary,
                                            fontSize = 15.sp,
                                            lineHeight = 21.sp,
                                        )
                                        Spacer(Modifier.height(10.dp))
                                        if (state.isLimitNotice) {
                                            PillButton("Sign in", filled = true, onClick = onOpenSettings)
                                        } else {
                                            PillButton("Try again", filled = false, onClick = { viewModel.retry() })
                                        }
                                    }
                                    state.output.isNotEmpty() -> Column {
                                        val settled = !state.isStale && !state.isTranslating
                                        val zomiOut = !state.zomiToEnglish
                                        state.confidenceLevel?.let {
                                            ConfidencePill(it)
                                            Spacer(Modifier.height(10.dp))
                                        }
                                        Text(
                                            if (settled) {
                                                underlinedResult(state.output, zomiOut) { word ->
                                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                    focusManager.clearFocus()
                                                    onLookup(word)
                                                }
                                            } else {
                                                AnnotatedString(state.output)
                                            },
                                            color = PortalColors.TextPrimary.copy(alpha = if (state.isStale) 0.5f else 1f),
                                            fontSize = 20.sp,
                                            lineHeight = 28.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                        if (settled) {
                                            val verifiedCount = remember(state.output, zomiOut) { verifiedWordsIn(state.output, zomiOut).size }
                                            if (verifiedCount > 0) {
                                                Spacer(Modifier.height(10.dp))
                                                VerifiedWordsLine(verifiedCount)
                                            }
                                        }
                                        if (state.confidenceLevel == ConfidenceLevel.LOW) {
                                            Spacer(Modifier.height(10.dp))
                                            LowConfidenceNote()
                                        }
                                    }
                                    state.isTranslating -> Row(verticalAlignment = Alignment.CenterVertically) {
                                        CircularProgressIndicator(color = PortalColors.Cyan, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                                        Spacer(Modifier.size(10.dp))
                                        Text(tr(if (state.isConnecting) "Connecting…" else "Translating…"), color = PortalColors.TextMuted, fontSize = 15.sp)
                                    }
                                    state.input.isNotBlank() -> Text(tr("Tap Translate for sentences. Single words appear as you type."), color = PortalColors.TextFaint, fontSize = 15.sp, lineHeight = 21.sp)
                                    else -> Text(tr("Translation appears here"), color = PortalColors.TextFaint, fontSize = 18.sp)
                                }
                            }
                            AnimatedVisibility(state.alternatives.isNotEmpty() && state.error == null && !state.isTranslating) {
                                Column {
                                    Spacer(Modifier.height(14.dp))
                                    OtherWaysList(state.alternatives, onPick = { viewModel.promoteAlternative(it) })
                                }
                            }
                        }
                    }
                }

                if (wide) {
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Column(Modifier.weight(1f)) {
                            inputCard(Modifier)
                            translateButton()
                        }
                        outputCard(Modifier.weight(1f))
                    }
                } else {
                    inputCard(Modifier)
                    translateButton()
                    Spacer(Modifier.height(12.dp))
                    outputCard(Modifier)
                }

                state.freeWordsLeft?.takeIf { it > 0 && user == null }?.let { left ->
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "${tr("Free today")}: $left ${tr("words left")}",
                        color = PortalColors.TextMuted,
                        fontSize = 13.sp,
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                    )
                }
            }
        }
    }
}

/** One of the "ways to translate" tiles: Documents, Camera, Conversation. */
@Composable
internal fun QuickTile(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = modifier
            .heightIn(min = 64.dp)
            .background(PortalColors.GlassFill, RoundedCornerShape(14.dp))
            .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
    ) {
        Icon(icon, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(20.dp))
        Spacer(Modifier.height(6.dp))
        Text(label, color = PortalColors.TextPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

@Composable
private fun LanguagePill(label: String, highlighted: Boolean, modifier: Modifier = Modifier) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .heightIn(min = 48.dp)
            .background(PortalColors.Cyan.copy(alpha = if (highlighted) 0.22f else 0.10f), RoundedCornerShape(12.dp)),
    ) {
        Text(
            label,
            color = if (highlighted) PortalColors.Cyan else PortalColors.TextPrimary,
            fontSize = 16.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
internal fun PillButton(
    label: String,
    filled: Boolean,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    immersive: Boolean = false,
    onClick: () -> Unit,
) {
    val fill = when {
        immersive && filled -> PortalColors.ImmersiveAccent
        immersive -> Color.White.copy(alpha = 0.12f)
        filled -> PortalColors.Cyan
        else -> PortalColors.Wash
    }
    val ink = when {
        immersive && filled -> PortalColors.ImmersiveOnAccent
        immersive -> Color.White
        filled -> PortalColors.OnPrimary
        else -> PortalColors.TextPrimary
    }
    TextButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .heightIn(min = 44.dp)
            .background(fill, RoundedCornerShape(50)),
    ) {
        Text(
            tr(label),
            color = ink,
            fontWeight = FontWeight.SemiBold,
            fontSize = 16.sp,
            modifier = Modifier.padding(horizontal = 10.dp),
        )
    }
}
