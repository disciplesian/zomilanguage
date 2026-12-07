package com.zomitranslator.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.R
import com.zomitranslator.app.data.Announcement
import com.zomitranslator.app.data.CommunityApi
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The newest live announcement for Android, until the person closes it. */
@Composable
fun AnnouncementBanner(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    var item by remember { mutableStateOf<Announcement?>(null) }
    var visible by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        val dismissed = CommunityApi.dismissed(context)
        item = CommunityApi.announcements().firstOrNull { it.id !in dismissed }
        visible = item != null
    }

    AnimatedVisibility(visible, enter = fadeIn(), exit = fadeOut() + shrinkVertically(), modifier = modifier) {
        val current = item ?: return@AnimatedVisibility
        Column {
            Row(
                verticalAlignment = Alignment.Top,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PortalColors.Yellow.copy(alpha = 0.10f), RoundedCornerShape(12.dp))
                    .border(1.dp, PortalColors.Yellow.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                    .padding(start = 14.dp, top = 14.dp, bottom = 14.dp, end = 2.dp)
                    .semantics(mergeDescendants = true) {},
            ) {
                Image(
                    painter = painterResource(R.drawable.zomi_mark),
                    contentDescription = null,
                    modifier = Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)),
                )
                Spacer(Modifier.size(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(current.title, color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    if (current.body.isNotBlank()) {
                        Spacer(Modifier.height(2.dp))
                        Text(current.body, color = PortalColors.TextSecondary, fontSize = 15.sp, lineHeight = 20.sp)
                    }
                }
                IconButton(
                    onClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        CommunityApi.dismiss(context, current.id)
                        visible = false
                    },
                    modifier = Modifier.padding(top = 0.dp),
                ) {
                    Icon(Icons.Filled.Close, contentDescription = tr("Close"), tint = PortalColors.TextSecondary, modifier = Modifier.size(18.dp))
                }
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

/** "Suggest a better translation": sends to the shared review queue. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SuggestTranslationSheet(
    sourceText: String,
    translatedText: String,
    sourceLang: String,
    targetLang: String,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val focusManager = LocalFocusManager.current
    var better by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var sent by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun close() {
        scope.launch { sheetState.hide() }.invokeOnCompletion { onDismiss() }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = PortalColors.Surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 20.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    tr("Suggest a better translation"),
                    color = PortalColors.TextPrimary,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = { close() }) {
                    Text(tr("Close"), color = PortalColors.Cyan, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            Spacer(Modifier.height(12.dp))

            if (sent) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
                ) {
                    Icon(Icons.Filled.Verified, contentDescription = null, tint = PortalColors.Green, modifier = Modifier.size(44.dp))
                    Spacer(Modifier.height(12.dp))
                    Text(tr("Thank you!"), color = PortalColors.TextPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(4.dp))
                    Text(tr("An editor checks every suggestion before anything changes."), color = PortalColors.TextSecondary, fontSize = 15.sp)
                }
                LaunchedEffect(Unit) {
                    delay(1600)
                    close()
                }
                return@Column
            }

            // What the person is correcting.
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PortalColors.Canvas, RoundedCornerShape(14.dp))
                    .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(14.dp))
                    .padding(14.dp),
            ) {
                Text(sourceText, color = PortalColors.TextSecondary, fontSize = 15.sp, maxLines = 4)
                HorizontalDivider(color = PortalColors.GlassBorder, modifier = Modifier.padding(vertical = 8.dp))
                Text(translatedText, color = PortalColors.TextPrimary, fontSize = 17.sp, fontWeight = FontWeight.Medium, maxLines = 6)
            }
            Spacer(Modifier.height(14.dp))

            SheetField(
                label = tr(if (targetLang == "zomi") "Better Zomi (optional)" else "Better translation (optional)"),
                value = better,
                placeholder = tr("Type how you would say it"),
                onChange = { better = it.take(300) },
            )
            Spacer(Modifier.height(14.dp))
            SheetField(
                label = tr("What is wrong?"),
                value = note,
                placeholder = tr("You can also just tap Send to report it."),
                onChange = { note = it.take(300) },
            )

            error?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = PortalColors.Red, fontSize = 15.sp)
            }
            Spacer(Modifier.height(16.dp))

            TextButton(
                onClick = {
                    if (sending) return@TextButton
                    focusManager.clearFocus()
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    sending = true
                    error = null
                    scope.launch {
                        try {
                            CommunityApi.report(sourceText, translatedText, sourceLang, targetLang, CommunityApi.composeReason(better, note))
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            sent = true
                        } catch (e: CommunityApi.SendException) {
                            error = e.message
                        } finally {
                            sending = false
                        }
                    }
                },
                enabled = !sending,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 50.dp)
                    .background(PortalColors.Cyan.copy(alpha = if (sending) 0.5f else 1f), RoundedCornerShape(14.dp)),
            ) {
                if (sending) {
                    CircularProgressIndicator(color = PortalColors.OnPrimary, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(8.dp))
                }
                Text(tr("Send"), color = PortalColors.OnPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
            Spacer(Modifier.height(10.dp))
            Text(tr("An editor checks every suggestion before anything changes."), color = PortalColors.TextMuted, fontSize = 13.sp)
        }
    }
}

@Composable
private fun SheetField(label: String, value: String, placeholder: String, onChange: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, color = PortalColors.TextSecondary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 64.dp)
                .background(PortalColors.Canvas, RoundedCornerShape(12.dp))
                .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(12.dp))
                .padding(12.dp),
        ) {
            if (value.isEmpty()) Text(placeholder, color = PortalColors.TextFaint, fontSize = 15.sp)
            BasicTextField(
                value = value,
                onValueChange = onChange,
                textStyle = TextStyle(color = PortalColors.TextPrimary, fontSize = 15.sp, lineHeight = 21.sp),
                cursorBrush = SolidColor(PortalColors.Cyan),
                modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
            )
        }
    }
}
