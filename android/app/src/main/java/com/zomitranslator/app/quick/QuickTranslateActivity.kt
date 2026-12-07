package com.zomitranslator.app.quick

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.FindReplace
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.zomitranslator.app.MainActivity
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.HistoryRepository
import com.zomitranslator.app.data.TranslateHandoff
import com.zomitranslator.app.data.TranslatePrefs
import com.zomitranslator.app.data.UiStrings
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.CoverageLine
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.components.TranslateButton
import com.zomitranslator.app.ui.screens.TranslateViewModel
import com.zomitranslator.app.ui.theme.AppTheme
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * A compact translate panel over whatever app is open. Opened from the Quick
 * Settings tile, from "Zomi Translator" in the text-selection menu, or from the
 * share sheet. Uses the same engine and rules as the Translate tab.
 */
class QuickTranslateActivity : ComponentActivity() {

    private lateinit var viewModel: TranslateViewModel

    /** True when the calling app lets us replace the selected text. */
    private val canReplace = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        UiStrings.initialize(applicationContext)
        TranslatePrefs.initialize(applicationContext)
        AuthManager.initialize(applicationContext)
        HistoryRepository.initialize(applicationContext)
        lifecycleScope.launch { AuthManager.restoreSession() }

        viewModel = ViewModelProvider(this)[TranslateViewModel::class.java]
        val incoming = if (savedInstanceState == null) incomingText(intent) else null

        lifecycleScope.launch {
            // The dictionary index makes single words instant and guesses the language.
            withContext(Dispatchers.Default) { DictionaryRepository.warmUp(applicationContext) }
            incoming?.let { viewModel.receive(TranslateHandoff(it, null)) }
        }

        setContent {
            AppTheme {
                QuickPanel(
                    viewModel = viewModel,
                    startWithKeyboard = incoming == null && savedInstanceState == null,
                    canReplace = canReplace.value,
                    onClose = { finish() },
                    onReplace = { replaceSelection(it) },
                    onOpenInApp = { openInApp() },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        incomingText(intent)?.let { viewModel.receive(TranslateHandoff(it, null)) }
    }

    private fun incomingText(intent: Intent?): String? {
        intent ?: return null
        return when (intent.action) {
            Intent.ACTION_PROCESS_TEXT -> {
                canReplace.value = !intent.getBooleanExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, true)
                intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString()
            }
            Intent.ACTION_SEND -> intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            else -> null
        }?.trim()?.takeIf { it.isNotEmpty() }
    }

    /** Sends the translation back to the app the text was selected in. */
    private fun replaceSelection(text: String) {
        setResult(Activity.RESULT_OK, Intent().putExtra(Intent.EXTRA_PROCESS_TEXT, text))
        finish()
    }

    private fun openInApp() {
        val state = viewModel.uiState.value
        val open = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (state.input.isNotBlank()) {
                putExtra(MainActivity.EXTRA_TEXT, state.input.trim())
                putExtra(MainActivity.EXTRA_ZOMI_TO_ENGLISH, state.zomiToEnglish)
            }
        }
        startActivity(open)
        finish()
    }

    override fun finish() {
        super.finish()
        if (Build.VERSION.SDK_INT >= 34) {
            overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, android.R.anim.fade_out)
        } else {
            @Suppress("DEPRECATION")
            overridePendingTransition(0, android.R.anim.fade_out)
        }
    }
}

@Composable
private fun QuickPanel(
    viewModel: TranslateViewModel,
    startWithKeyboard: Boolean,
    canReplace: Boolean,
    onClose: () -> Unit,
    onReplace: (String) -> Unit,
    onOpenInApp: () -> Unit,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val clipboard = LocalClipboardManager.current
    val haptics = LocalHapticFeedback.current
    val keyboard = LocalSoftwareKeyboardController.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val focus = remember { FocusRequester() }
    var swapTurns by remember { mutableFloatStateOf(0f) }
    val rotation by animateFloatAsState(swapTurns, label = "quickSwap")
    var shown by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        shown = true
        if (startWithKeyboard) {
            runCatching { focus.requestFocus() }
            keyboard?.show()
        }
    }

    fun submit() {
        keyboard?.hide()
        viewModel.translateNow()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.45f))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onClose() },
        contentAlignment = Alignment.BottomCenter,
    ) {
        AnimatedVisibility(
            visible = shown,
            enter = slideInVertically(tween(220)) { it / 3 } + fadeIn(tween(180)),
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 560.dp)
                    .fillMaxWidth()
                    .imePadding()
                    .background(PortalColors.Canvas, RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
                    .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
                    // Taps inside the panel never close it.
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(top = 10.dp, bottom = 12.dp),
            ) {
                Box(
                    Modifier
                        .align(Alignment.CenterHorizontally)
                        .size(width = 36.dp, height = 4.dp)
                        .background(PortalColors.TextFaint, RoundedCornerShape(50)),
                )
                Spacer(Modifier.height(8.dp))

                // Direction and close
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(state.sourceLabel, color = PortalColors.TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    IconButton(
                        onClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            swapTurns += 180f
                            viewModel.swapDirection()
                        },
                        modifier = Modifier.semantics { contentDescription = tr("Swap languages") },
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier.size(36.dp).background(PortalColors.Cyan.copy(alpha = 0.16f), CircleShape),
                        ) {
                            Icon(Icons.Filled.SwapHoriz, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.rotate(rotation))
                        }
                    }
                    Text(state.targetLabel, color = PortalColors.Cyan, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = onClose) {
                        Icon(Icons.Filled.Close, contentDescription = tr("Close"), tint = PortalColors.TextSecondary)
                    }
                }

                // Input
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(PortalColors.GlassFill, RoundedCornerShape(18.dp))
                        .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(18.dp))
                        .padding(14.dp),
                ) {
                    Box {
                        if (state.input.isEmpty()) {
                            Text(tr("Type or paste text"), color = PortalColors.TextFaint, fontSize = 18.sp)
                        }
                        BasicTextField(
                            value = state.input,
                            onValueChange = viewModel::onInputChange,
                            textStyle = TextStyle(color = PortalColors.TextPrimary, fontSize = 18.sp, lineHeight = 26.sp),
                            cursorBrush = SolidColor(PortalColors.Cyan),
                            maxLines = 5,
                            keyboardOptions = KeyboardOptions(
                                capitalization = KeyboardCapitalization.None,
                                autoCorrectEnabled = false,
                                imeAction = ImeAction.Go,
                            ),
                            keyboardActions = KeyboardActions(onGo = { submit() }, onDone = { submit() }),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 52.dp)
                                .focusRequester(focus)
                                .semantics { contentDescription = "${tr("Type or paste text")} (${state.sourceLabel})" },
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Spacer(Modifier.weight(1f))
                        if (state.input.isEmpty()) {
                            TextButton(onClick = {
                                clipboard.getText()?.text?.takeIf { it.isNotBlank() }?.let {
                                    keyboard?.hide()
                                    viewModel.onPaste(it)
                                }
                            }) {
                                Icon(Icons.Filled.ContentPaste, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.size(6.dp))
                                Text(tr("Paste"), color = PortalColors.Cyan, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                            }
                        } else {
                            IconButton(onClick = { viewModel.clear() }) {
                                Icon(Icons.Filled.Close, contentDescription = tr("Clear"), tint = PortalColors.TextMuted)
                            }
                        }
                    }
                }

                AnimatedVisibility(state.input.isNotBlank() && (state.canTranslate || state.isTranslating)) {
                    Column {
                        Spacer(Modifier.height(10.dp))
                        TranslateButton(enabled = state.canTranslate, busy = state.isTranslating, onClick = { submit() })
                    }
                }

                // Result
                val hasResult = state.output.isNotEmpty() && state.error == null
                AnimatedVisibility(hasResult || state.error != null || (state.isTranslating && state.output.isEmpty())) {
                    Column(
                        modifier = Modifier
                            .padding(top = 12.dp)
                            .fillMaxWidth()
                            .heightIn(max = 260.dp)
                            .background(PortalColors.Cyan.copy(alpha = 0.06f), RoundedCornerShape(18.dp))
                            .border(1.dp, PortalColors.Cyan.copy(alpha = 0.22f), RoundedCornerShape(18.dp))
                            .padding(14.dp),
                    ) {
                        when {
                            state.error != null -> Text(state.error ?: "", color = PortalColors.TextSecondary, fontSize = 15.sp, lineHeight = 21.sp)
                            state.output.isEmpty() -> Row(verticalAlignment = Alignment.CenterVertically) {
                                CircularProgressIndicator(color = PortalColors.Cyan, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.size(10.dp))
                                Text(tr(if (state.isConnecting) "Connecting\u2026" else "Translating\u2026"), color = PortalColors.TextMuted, fontSize = 15.sp)
                            }
                            else -> {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    state.source?.let { SourceBadge(it) }
                                    Spacer(Modifier.weight(1f))
                                }
                                Spacer(Modifier.height(8.dp))
                                Column(Modifier.verticalScroll(rememberScrollState()).weight(1f, fill = false)) {
                                    Text(
                                        state.output,
                                        color = PortalColors.TextPrimary.copy(alpha = if (state.isStale) 0.5f else 1f),
                                        fontSize = 20.sp,
                                        lineHeight = 28.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    if (state.alternatives.isNotEmpty()) {
                                        Spacer(Modifier.height(6.dp))
                                        Text(
                                            "${tr("Also")}: ${state.alternatives.joinToString(", ")}",
                                            color = PortalColors.TextMuted,
                                            fontSize = 15.sp,
                                        )
                                    }
                                    state.coverage?.takeIf { !state.isStale }?.let {
                                        Spacer(Modifier.height(8.dp))
                                        CoverageLine(it)
                                    }
                                }
                            }
                        }
                    }
                }

                // Actions
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (hasResult && !state.isStale) {
                        QuickAction(Icons.Filled.ContentCopy, tr("Copy")) {
                            clipboard.setText(AnnotatedString(state.output))
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            Toast.makeText(context, tr("Copied"), Toast.LENGTH_SHORT).show()
                        }
                        if (canReplace) {
                            QuickAction(Icons.Filled.FindReplace, tr("Replace")) { onReplace(state.output) }
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    QuickAction(Icons.AutoMirrored.Filled.OpenInNew, tr("Open app")) { onOpenInApp() }
                }
            }
        }
    }
}

@Composable
private fun QuickAction(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        modifier = Modifier
            .heightIn(min = 44.dp)
            .background(Color.White.copy(alpha = 0.08f), RoundedCornerShape(50)),
    ) {
        Icon(icon, contentDescription = null, tint = PortalColors.TextPrimary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.size(6.dp))
        Text(label, color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.Medium)
    }
}
