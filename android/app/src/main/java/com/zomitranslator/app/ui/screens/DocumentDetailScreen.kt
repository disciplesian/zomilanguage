package com.zomitranslator.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.DocumentRecord
import com.zomitranslator.app.data.DocumentsApi
import com.zomitranslator.app.data.DocumentsException
import com.zomitranslator.app.data.Speaker
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.components.SourceColors
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** One document: its sections side by side, translate with live progress,
 *  rename and delete. Export comes with the Android export sheet. */
@Composable
fun DocumentDetailScreen(
    id: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptics = LocalHapticFeedback.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var record by remember { mutableStateOf<DocumentRecord?>(null) }
    var isTranslating by remember { mutableStateOf(false) }
    var progressLine by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf<String?>(null) }
    var showRename by remember { mutableStateOf(false) }
    var renameText by remember { mutableStateOf("") }
    var showDelete by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }
    var jobKey by remember { mutableStateOf(0) }

    DisposableEffect(id) {
        onDispose { jobKey++ } // cancels the translating loop when leaving
    }

    fun reload() {
        scope.launch {
            try {
                val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                record = DocumentsApi.get(token, id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: DocumentsException) {
                errorText = documentsMessage(e)
            } catch (e: Exception) {
                errorText = tr("That didn't work. Please try again.")
            }
        }
    }

    androidx.compose.runtime.LaunchedEffect(id) { reload() }

    val document = record?.summary
    val sections = record?.sections ?: emptyList()
    val verifiedShare = document?.wordsTotal?.takeIf { it > 0 }?.let { total ->
        (document.wordsVerified * 100f / total).toInt()
    }
    val canTranslate = !isTranslating && sections.any { it.translation == null }

    fun share() {
        val current = record ?: return
        val text = current.sections.filter { it.translation != null }.joinToString("\n\n") { section ->
            "${section.text}\n\u2192 ${section.translation}"
        }
        if (text.isEmpty()) {
            errorText = tr("Translate the document first, then export it.")
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "${current.summary.title}\n\n$text")
        }
        context.startActivity(Intent.createChooser(intent, "Share translation"))
    }

    fun translateAll() {
        val current = record ?: return
        val key = ++jobKey
        isTranslating = true
        errorText = null
        scope.launch {
            val total = current.sections.size
            while (key == jobKey) {
                val next = current.sections.firstOrNull { it.translation == null }?.index ?: break
                progressLine = tf("Part %d of %d", next + 1, total)
                try {
                    val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                    val result = DocumentsApi.translateSection(token, id, next)
                    val at = current.sections.indexOfFirst { it.index == result.index }
                    if (at >= 0) {
                        current.sections[at].translation = result.translation
                        current.sections[at].source = result.source
                        record = current.copy(sections = current.sections.toList())
                    }
                    result.sectionsDone?.let { current.summary.sectionsDone = it }
                    result.wordsTotal?.let { current.summary.wordsTotal = it }
                    result.wordsVerified?.let { current.summary.wordsVerified = it }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: DocumentsException) {
                    if (e.code != "already_done") {
                        errorText = tr("Some parts couldn't be translated. Tap Translate to try them again.")
                    }
                    break
                } catch (e: Exception) {
                    if (key == jobKey) {
                        errorText = tr("Some parts couldn't be translated. Tap Translate to try them again.")
                    }
                    break
                }
            }
            if (key == jobKey) isTranslating = false
        }
    }

    Box(modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(top = 12.dp, bottom = 24.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = tr("Back"), tint = PortalColors.TextPrimary)
                }
                Text(
                    document?.title ?: tr("Documents"),
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    modifier = Modifier.weight(1f).semantics { heading() },
                )
                Box {
                    IconButton(onClick = { showMenu = true }) {
                        Icon(Icons.Filled.MoreVert, contentDescription = tr("More"), tint = PortalColors.TextSecondary)
                    }
                    DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                        DropdownMenuItem(
                            text = { Text(tr("Rename"), fontSize = 15.sp) },
                            leadingIcon = { Icon(Icons.Filled.Edit, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                showMenu = false
                                renameText = document?.title ?: ""
                                showRename = true
                            },
                        )
                        DropdownMenuItem(
                            text = { Text(tr("Share"), fontSize = 15.sp) },
                            leadingIcon = { Icon(Icons.Filled.Share, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                showMenu = false
                                share()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text(tr("Delete"), fontSize = 15.sp, color = PortalColors.Red) },
                            leadingIcon = { Icon(Icons.Filled.Delete, contentDescription = null, tint = PortalColors.Red, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                showMenu = false
                                showDelete = true
                            },
                        )
                    }
                }
            }
            Spacer(Modifier.height(10.dp))

            when {
                document == null && errorText == null -> Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 48.dp),
                ) {
                    CircularProgressIndicator(color = PortalColors.Cyan, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                }
                document == null -> Text(
                    errorText ?: "",
                    color = PortalColors.TextSecondary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
                )
                else -> {
                    // Header stats
                    GlassCard(modifier = Modifier.padding(bottom = 12.dp)) {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    "${document.sourceLang.label()} \u2192 ${document.targetLang.label()}",
                                    color = PortalColors.TextPrimary,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(tf("%d words", document.wordCount), color = PortalColors.TextSecondary, fontSize = 13.sp)
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                LinearProgressIndicator(
                                    progress = { document.sectionsDone.toFloat() / maxOf(document.sectionCount, 1).toFloat() },
                                    color = SourceColors.Verified,
                                    trackColor = Color.White.copy(alpha = 0.1f),
                                    modifier = Modifier.weight(1f).height(4.dp),
                                )
                                Spacer(Modifier.size(10.dp))
                                Text(
                                    tf("%d of %d parts done", document.sectionsDone, document.sectionCount),
                                    color = PortalColors.TextSecondary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                            if (verifiedShare != null && document.sectionsDone > 0) {
                                Spacer(Modifier.height(8.dp))
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Filled.Verified, contentDescription = null, tint = SourceColors.Verified, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.size(6.dp))
                                    Text(
                                        tf("%d%% of this document is verified", verifiedShare),
                                        color = PortalColors.TextSecondary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                            }
                        }
                    }

                    // Translate / cancel
                    Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)) {
                        PillButton(
                            label = if (isTranslating) progressLine else tr(if (document.sectionsDone == 0) "Translate" else "Translate the rest"),
                            filled = canTranslate,
                            enabled = canTranslate,
                            modifier = Modifier.weight(1f),
                        ) {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            translateAll()
                        }
                        if (isTranslating) {
                            PillButton(tr("Cancel"), filled = false, modifier = Modifier.widthIn(min = 100.dp)) {
                                jobKey++
                                isTranslating = false
                            }
                        }
                    }
                    errorText?.let {
                        Spacer(Modifier.height(10.dp))
                        Text(it, color = PortalColors.Yellow, fontSize = 14.sp, fontWeight = FontWeight.Medium, lineHeight = 20.sp)
                    }

                    Spacer(Modifier.height(12.dp))
                    if (sections.isEmpty()) {
                        Text(
                            tr("This document has no text."),
                            color = PortalColors.TextSecondary,
                            fontSize = 15.sp,
                        )
                    } else {
                        sections.forEach { section ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(bottom = 12.dp)
                                    .background(PortalColors.GlassFill, RoundedCornerShape(16.dp))
                                    .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(16.dp))
                                    .padding(14.dp),
                            ) {
                                Text(
                                    section.text,
                                    color = PortalColors.TextSecondary,
                                    fontSize = 15.sp,
                                    lineHeight = 21.sp,
                                )
                                when {
                                    section.translation != null -> {
                                        Spacer(Modifier.height(8.dp))
                                        Row(verticalAlignment = Alignment.Top) {
                                            Text(
                                                section.translation ?: "",
                                                color = PortalColors.TextPrimary,
                                                fontSize = 17.sp,
                                                fontWeight = FontWeight.Medium,
                                                lineHeight = 24.sp,
                                                modifier = Modifier.weight(1f),
                                            )
                                            Spacer(Modifier.size(8.dp))
                                            Column(horizontalAlignment = Alignment.End) {
                                                section.source?.let { SourceBadge(it) }
                                                if (document.sourceLang == "zomi") {
                                                    IconButton(onClick = { Speaker.speakEnglish(context, section.translation ?: "") }) {
                                                        Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = tr("Hear English"), tint = PortalColors.TextSecondary, modifier = Modifier.size(18.dp))
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    isTranslating -> {
                                        Spacer(Modifier.height(8.dp))
                                        Text(tr("Translating…"), color = PortalColors.TextMuted, fontSize = 13.sp)
                                    }
                                    else -> {}
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showRename) {
        AlertDialog(
            onDismissRequest = { showRename = false },
            title = { Text(tr("Rename"), fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                OutlinedTextField(
                    value = renameText,
                    onValueChange = { renameText = it },
                    singleLine = true,
                    textStyle = TextStyle(color = PortalColors.TextPrimary, fontSize = 17.sp),
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = PortalColors.Cyan.copy(alpha = 0.5f),
                        unfocusedBorderColor = PortalColors.GlassBorder,
                    ),
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val title = renameText.trim()
                    if (title.isEmpty()) return@TextButton
                    showRename = false
                    scope.launch {
                        try {
                            val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                            DocumentsApi.rename(token, id, title)
                            val current = record ?: return@launch
                            current.summary.title = title
                            record = current.copy(summary = current.summary)
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: DocumentsException) {
                            errorText = documentsMessage(e)
                        } catch (e: Exception) {
                            errorText = tr("That didn't work. Please try again.")
                        }
                    }
                }) { Text(tr("Rename"), color = PortalColors.Cyan, fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = {
                TextButton(onClick = { showRename = false }) {
                    Text(tr("Cancel"), color = PortalColors.TextSecondary)
                }
            },
        )
    }

    if (showDelete) {
        AlertDialog(
            onDismissRequest = { showDelete = false },
            title = { Text(tr("Delete this document?"), fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                Text(
                    tr("The document and its translation are removed from your library on every device."),
                    fontSize = 15.sp,
                    lineHeight = 21.sp,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showDelete = false
                    scope.launch {
                        try {
                            val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                            DocumentsApi.delete(token, id)
                            onBack()
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: DocumentsException) {
                            errorText = documentsMessage(e)
                        } catch (e: Exception) {
                            errorText = tr("That didn't work. Please try again.")
                        }
                    }
                }) { Text(tr("Delete"), color = PortalColors.Red, fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = {
                TextButton(onClick = { showDelete = false }) {
                    Text(tr("Cancel"), color = PortalColors.TextSecondary)
                }
            },
        )
    }
}
