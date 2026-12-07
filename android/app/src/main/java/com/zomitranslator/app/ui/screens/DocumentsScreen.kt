package com.zomitranslator.app.ui.screens

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.DocumentScanner
import androidx.compose.material.icons.filled.Keyboard
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.DocumentAllowance
import com.zomitranslator.app.data.DocumentPartOffer
import com.zomitranslator.app.data.DocumentSummary
import com.zomitranslator.app.data.DocumentsApi
import com.zomitranslator.app.data.DocumentsException
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.components.SourceColors
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Maps a server error code to a short, kind message, like iPhone. */
internal fun documentsMessage(error: DocumentsException): String = when (error.code) {
    "limit_reached", "too_long" ->
        tr("This week's documents are used up. The count resets soon — check your allowance at the top of the library.")
    "rate_limited", "TOO_MANY_REQUESTS" -> tr("You've tried a lot just now. Please wait a minute.")
    "unauthorized" -> tr("Sign in to use documents.")
    "file_too_large", "photo_too_large", "audio_too_large", "text_too_long" -> tr("That file is too large.")
    "no_text", "unsupported_file", "no_speech", "read_failed", "transcribe_failed" ->
        tr("No text was found in it. Try a PDF, a text file or a clearer photo.")
    "invalid_text" -> error.detail ?: tr("This text repeats the same letters over and over.")
    else -> tr("That didn't work. Please try again.")
}

/** English interface template with %d placeholders filled in order. */
internal fun tf(template: String, vararg args: Any?): String {
    var out = tr(template)
    for (arg in args) out = out.replaceFirst("%d", arg.toString())
    return out.replace("%%", "%")
}

internal fun documentWordCount(text: String): Int =
    text.trim().split(Regex("\\s+")).count { it.isNotEmpty() }

internal fun defaultDocumentTitle(): String =
    SimpleDateFormat("d MMM", Locale.getDefault()).format(Date())

/** The documents library: every uploaded document, this week's allowance,
 *  and the flow that adds a new one (paste, file, or photos of pages). */
@Composable
fun DocumentsScreen(
    onBack: () -> Unit,
    onOpenDocument: (String) -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val user by AuthManager.user.collectAsStateWithLifecycle()
    var documents by remember { mutableStateOf<List<DocumentSummary>>(emptyList()) }
    var allowance by remember { mutableStateOf<DocumentAllowance?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var errorText by remember { mutableStateOf<String?>(null) }
    var showNew by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    fun refresh() {
        scope.launch {
            errorText = null
            try {
                val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                val (list, week) = DocumentsApi.list(token)
                documents = list
                allowance = week
            } catch (e: CancellationException) {
                throw e
            } catch (e: DocumentsException) {
                errorText = documentsMessage(e)
            } catch (e: Exception) {
                errorText = tr("That didn't work. Please try again.")
            }
            isLoading = false
        }
    }

    LaunchedEffect(user) { if (user != null) refresh() else isLoading = false }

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
                    tr("Documents"),
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { heading() },
                )
            }
            Spacer(Modifier.height(8.dp))

            if (user == null) {
                GuestGate(onOpenSettings = onOpenSettings, modifier = Modifier.fillMaxWidth())
            } else {
                when {
                    isLoading -> Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth().padding(vertical = 48.dp),
                    ) {
                        CircularProgressIndicator(color = PortalColors.Cyan, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(10.dp))
                        Text(tr("Loading…"), color = PortalColors.TextMuted, fontSize = 15.sp)
                    }
                    errorText != null -> Text(
                        errorText ?: "",
                        color = PortalColors.TextSecondary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
                    )
                    else -> {
                        allowance?.let { AllowanceCard(it) }
                        if (documents.isEmpty()) {
                            EmptyState(onAdd = { showNew = true })
                        } else {
                            Spacer(Modifier.height(12.dp))
                            documents.forEach { document -> DocumentRow(document) { onOpenDocument(document.id) } }
                            Spacer(Modifier.height(10.dp))
                            Text(
                                tr("Documents show which parts are verified and which are AI."),
                                color = PortalColors.TextMuted,
                                fontSize = 12.sp,
                            )
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
                PillButton(tr("Add a document"), filled = true) {
                    showNew = true
                }
            }
        }

        if (showNew) {
            NewDocumentSheet(
                onDismiss = { showNew = false },
                onCreated = { id ->
                    showNew = false
                    isLoading = true
                    refresh()
                    id?.let(onOpenDocument)
                },
            )
        }
    }
}

/** Guests can't use documents: the allowance belongs to an account. */
@Composable
private fun GuestGate(onOpenSettings: () -> Unit, modifier: Modifier = Modifier) {
    GlassCard(modifier = modifier) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
            Icon(Icons.Filled.Description, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(34.dp))
            Spacer(Modifier.height(12.dp))
            Text(
                tr("Documents translate letters, forms and pages up to 7,000 words."),
                color = PortalColors.TextPrimary,
                fontSize = 17.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                lineHeight = 24.sp,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                tr("Sign in to use documents — 3 a week, kept in your library."),
                color = PortalColors.TextSecondary,
                fontSize = 15.sp,
                textAlign = TextAlign.Center,
                lineHeight = 21.sp,
            )
            Spacer(Modifier.height(14.dp))
            PillButton(tr("Sign in"), filled = true, onClick = onOpenSettings)
        }
    }
}

@Composable
private fun AllowanceCard(allowance: DocumentAllowance) {
    GlassCard(modifier = Modifier.padding(bottom = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Description, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(22.dp))
            Spacer(Modifier.size(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    tf("%d of %d documents left this week", allowance.remaining, allowance.limit),
                    color = PortalColors.TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    tf("Up to %d words each", allowance.maxWords),
                    color = PortalColors.TextSecondary,
                    fontSize = 13.sp,
                )
            }
        }
    }
}

@Composable
private fun EmptyState(onAdd: () -> Unit) {
    GlassCard(modifier = Modifier.padding(bottom = 12.dp)) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
            Icon(Icons.Filled.DocumentScanner, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(34.dp))
            Spacer(Modifier.height(10.dp))
            Text(tr("No documents yet"), color = PortalColors.TextPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(6.dp))
            Text(
                tr("Add a letter, form or photo of a page. You check the text before anything is sent."),
                color = PortalColors.TextSecondary,
                fontSize = 15.sp,
                textAlign = TextAlign.Center,
                lineHeight = 21.sp,
            )
        }
    }
}

@Composable
private fun DocumentRow(document: DocumentSummary, onOpen: () -> Unit) {
    val haptics = LocalHapticFeedback.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 10.dp)
            .background(PortalColors.GlassFill, RoundedCornerShape(16.dp))
            .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(16.dp))
            .clickable {
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onOpen()
            }
            .padding(14.dp),
    ) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Description, contentDescription = null, tint = PortalColors.Cyan, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text(
                    document.title,
                    color = PortalColors.TextPrimary,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    modifier = Modifier.weight(1f),
                )
                if (document.sectionsDone < document.sectionCount) {
                    Text(
                        tr("Translate"),
                        color = PortalColors.Canvas,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .background(PortalColors.Cyan, RoundedCornerShape(50))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "${document.sourceLang.label()} \u2192 ${document.targetLang.label()}",
                    color = PortalColors.TextSecondary,
                    fontSize = 13.sp,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    tf("%d words", document.wordCount),
                    color = PortalColors.TextSecondary,
                    fontSize = 13.sp,
                )
            }
            if (document.sectionCount > 0) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    LinearProgressIndicator(
                        progress = { document.sectionsDone.toFloat() / document.sectionCount.toFloat() },
                        color = SourceColors.Verified,
                        trackColor = Color.White.copy(alpha = 0.1f),
                        modifier = Modifier.weight(1f).height(4.dp),
                    )
                    Spacer(Modifier.size(10.dp))
                    Text(
                        tf("%d of %d parts done", document.sectionsDone, document.sectionCount),
                        color = PortalColors.TextMuted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }
    }
}

internal fun String.label(): String = if (this == "zomi") "Zomi" else "English"

// MARK: - New document flow

private enum class SourceTab { PASTE, FILE, PHOTO }

/** One flow: choose paste, file or photos, check the extracted text, then
 *  send it. A document longer than the word limit is offered as parts. */
@Composable
private fun NewDocumentSheet(
    onDismiss: () -> Unit,
    onCreated: (String?) -> Unit,
) {
    val haptics = LocalHapticFeedback.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var source by remember { mutableStateOf(SourceTab.PASTE) }
    var pastedText by remember { mutableStateOf("") }
    var title by remember { mutableStateOf("") }
    var isZomiToEnglish by remember { mutableStateOf(true) }
    var isReading by remember { mutableStateOf(false) }
    var extractedText by remember { mutableStateOf<String?>(null) }
    var isCreating by remember { mutableStateOf(false) }
    var errorText by remember { mutableStateOf<String?>(null) }
    var partsOffer by remember { mutableStateOf<Pair<Int, List<DocumentPartOffer>>?>(null) }

    val textForCreate = extractedText ?: pastedText
    val canCreate = textForCreate.trim().isNotEmpty() && !isCreating && !isReading

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            scope.launch {
                isReading = true
                errorText = null
                source = SourceTab.FILE
                val result = withContext(Dispatchers.IO) { readPickedFile(context, uri) }
                result.fold(
                    onSuccess = { text ->
                        if (title.isBlank()) title = defaultDocumentTitle()
                        extractedText = text
                    },
                    onFailure = { e ->
                        errorText = when (e) {
                            is DocumentsException -> documentsMessage(e)
                            else -> tr("That file couldn't be read. Try a PDF or a text file.")
                        }
                    },
                )
                isReading = false
            }
        }
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(maxItems = 5)) { uris ->
        if (uris.isNotEmpty()) {
            scope.launch {
                isReading = true
                errorText = null
                source = SourceTab.PHOTO
                val joined = StringBuilder()
                for (uri in uris) {
                    val jpeg = withContext(Dispatchers.IO) { readPhotoJpeg(context, uri) }
                    if (jpeg == null) continue
                    try {
                        val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                        joined.append(DocumentsApi.extract(token, "image/jpeg", jpeg))
                        joined.append("\n\n")
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: DocumentsException) {
                        errorText = documentsMessage(e)
                    } catch (e: Exception) {
                        errorText = tr("That didn't work. Please try again.")
                    }
                }
                if (joined.isNotBlank()) {
                    extractedText = joined.toString().trim()
                    if (title.isBlank()) title = defaultDocumentTitle()
                } else if (errorText == null) {
                    errorText = tr("No text was found. Move closer and try again.")
                }
                isReading = false
            }
        }
    }

    fun sendText(): String = if (source == SourceTab.PASTE) pastedText else extractedText.orEmpty()

    fun create(text: String, documentTitle: String, onDone: (String?) -> Unit) {
        scope.launch {
            isCreating = true
            errorText = null
            try {
                val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                val (id, _) = DocumentsApi.create(
                    token = token,
                    title = documentTitle,
                    text = text,
                    source = if (isZomiToEnglish) "zomi" else "english",
                    target = if (isZomiToEnglish) "english" else "zomi",
                )
                onDone(id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: DocumentsException) {
                if (e.code == "too_long" && e.parts.isNotEmpty()) {
                    partsOffer = (e.words ?: documentWordCount(text)) to e.parts
                } else {
                    errorText = documentsMessage(e)
                }
            } catch (e: Exception) {
                errorText = tr("That didn't work. Please try again.")
            }
            isCreating = false
        }
    }

    fun createParts(offer: List<DocumentPartOffer>, words: Int) {
        val normalized = sendText()
            .replace("\r\n", "\n")
            .replace("\r", "\n")
            .trim()
        val baseTitle = title.ifBlank { defaultDocumentTitle() }
        scope.launch {
            isCreating = true
            errorText = null
            var firstId: String? = null
            for (part in offer) {
                val slice = normalized.drop(part.start).take(part.end - part.start)
                val partTitle = if (offer.size > 1) "$baseTitle — ${part.index + 1}/${offer.size}" else baseTitle
                try {
                    val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
                    val (id, _) = DocumentsApi.create(
                        token = token,
                        title = partTitle,
                        text = slice,
                        source = if (isZomiToEnglish) "zomi" else "english",
                        target = if (isZomiToEnglish) "english" else "zomi",
                    )
                    if (firstId == null) firstId = id
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    errorText = tr("Some parts couldn't be added. Check your library and try the rest again.")
                    break
                }
            }
            isCreating = false
            if (firstId != null) onCreated(firstId)
        }
    }

    partsOffer?.let { (words, parts) ->
        AlertDialog(
            onDismissRequest = { partsOffer = null },
            title = { Text(tr("Translate in parts?"), fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                Text(
                    tf(
                        "This document is %d words — over the %d-word limit. It can go as %d parts, each with its own document in your library.",
                        words, 7000, parts.size,
                    ),
                    fontSize = 15.sp,
                    lineHeight = 21.sp,
                )
            },
            confirmButton = {
                TextButton(onClick = { partsOffer = null; createParts(parts, words) }) {
                    Text(tf("Translate %d parts", parts.size), color = PortalColors.Cyan, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { partsOffer = null }) {
                    Text(tr("Cancel"), color = PortalColors.TextSecondary)
                }
            },
        )
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PortalColors.Canvas.copy(alpha = 0.985f))
            .clickable(indication = null, interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }) {},
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(top = 12.dp, bottom = 24.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onDismiss) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = tr("Close"), tint = PortalColors.TextPrimary)
                }
                Text(
                    tr("New document"),
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { heading() },
                )
            }
            Spacer(Modifier.height(14.dp))

            // Direction pills
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PortalColors.GlassFill, RoundedCornerShape(50))
                    .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(50))
                    .padding(4.dp),
            ) {
                DirectionPill("Zomi \u2192 English", selected = isZomiToEnglish, modifier = Modifier.weight(1f)) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    isZomiToEnglish = true
                }
                DirectionPill("English \u2192 Zomi", selected = !isZomiToEnglish, modifier = Modifier.weight(1f)) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    isZomiToEnglish = false
                }
            }
            Spacer(Modifier.height(14.dp))

            // Source tabs
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SourceTile(Icons.Filled.Keyboard, tr("Type or paste"), source == SourceTab.PASTE, Modifier.weight(1f)) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    errorText = null
                    source = SourceTab.PASTE
                }
                SourceTile(Icons.Filled.Description, tr("PDF or file"), source == SourceTab.FILE, Modifier.weight(1f)) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    errorText = null
                    filePicker.launch("*/*")
                }
                SourceTile(Icons.Filled.CameraAlt, tr("Photo of a page"), source == SourceTab.PHOTO, Modifier.weight(1f)) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    errorText = null
                    photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }
            }
            Spacer(Modifier.height(14.dp))

            when (source) {
                SourceTab.PASTE -> Column {
                    androidx.compose.material3.OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        placeholder = { Text(tr("Document title"), color = PortalColors.TextFaint, fontSize = 15.sp) },
                        textStyle = androidx.compose.ui.text.TextStyle(
                            color = PortalColors.TextPrimary,
                            fontSize = 17.sp,
                        ),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = PortalColors.Cyan.copy(alpha = 0.5f),
                            unfocusedBorderColor = PortalColors.GlassBorder,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    androidx.compose.material3.OutlinedTextField(
                        value = pastedText,
                        onValueChange = { pastedText = it },
                        placeholder = { Text(tr("Type or paste text"), color = PortalColors.TextFaint, fontSize = 15.sp) },
                        textStyle = androidx.compose.ui.text.TextStyle(
                            color = PortalColors.TextPrimary,
                            fontSize = 15.sp,
                            lineHeight = 21.sp,
                        ),
                        shape = RoundedCornerShape(12.dp),
                        minLines = 6,
                        colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = PortalColors.Cyan.copy(alpha = 0.5f),
                            unfocusedBorderColor = PortalColors.GlassBorder,
                        ),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp),
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(tr("Up to 7,000 words"), color = PortalColors.TextMuted, fontSize = 12.sp)
                }
                SourceTab.FILE, SourceTab.PHOTO -> Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    Text(
                        tr(if (source == SourceTab.FILE) {
                            "A PDF or a text file. Its text is read for your check."
                        } else {
                            "One or more photos of printed pages. Their text is read for your check."
                        }),
                        color = PortalColors.TextSecondary,
                        fontSize = 15.sp,
                        textAlign = TextAlign.Center,
                        lineHeight = 21.sp,
                    )
                    if (source == SourceTab.PHOTO) {
                        Spacer(Modifier.height(10.dp))
                        PillButton(tr("Choose photos"), filled = true) {
                            photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        }
                    } else {
                        Spacer(Modifier.height(10.dp))
                        PillButton(tr("Choose a file"), filled = true) { filePicker.launch("*/*") }
                    }
                }
            }

            if (isReading) {
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(color = PortalColors.Cyan, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(10.dp))
                    Text(tr("Reading…"), color = PortalColors.TextMuted, fontSize = 15.sp)
                }
            }

            if (source != SourceTab.PASTE) {
                extractedText?.let { text ->
                    Spacer(Modifier.height(12.dp))
                    androidx.compose.material3.OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        placeholder = { Text(tr("Document title"), color = PortalColors.TextFaint, fontSize = 15.sp) },
                        textStyle = androidx.compose.ui.text.TextStyle(color = PortalColors.TextPrimary, fontSize = 17.sp),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = PortalColors.Cyan.copy(alpha = 0.5f),
                            unfocusedBorderColor = PortalColors.GlassBorder,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text.take(1200) + if (text.length > 1200) "…" else "",
                        color = PortalColors.TextSecondary,
                        fontSize = 15.sp,
                        lineHeight = 21.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(PortalColors.GlassFill, RoundedCornerShape(12.dp))
                            .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(12.dp))
                            .padding(12.dp),
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(tf("%d words", documentWordCount(text)), color = PortalColors.TextMuted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }

            if (errorText != null) {
                Spacer(Modifier.height(10.dp))
                Text(errorText ?: "", color = PortalColors.Yellow, fontSize = 14.sp, fontWeight = FontWeight.Medium, lineHeight = 20.sp)
            }

            Spacer(Modifier.height(16.dp))
            PillButton(tr("Add to my library"), filled = canCreate, enabled = canCreate) {
                val text = sendText().trim()
                if (text.isEmpty()) return@PillButton
                create(text, title.ifBlank { defaultDocumentTitle() }, onCreated)
            }
            Spacer(Modifier.height(8.dp))
            Text(
                tr("You check the text before anything is sent. Nothing is translated until you tap Translate."),
                color = PortalColors.TextMuted,
                fontSize = 12.sp,
                lineHeight = 17.sp,
            )
        }
    }
}

@Composable
private fun DirectionPill(title: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .heightIn(min = 44.dp)
            .background(if (selected) PortalColors.Cyan else Color.Transparent, RoundedCornerShape(50))
            .clickable(onClick = onClick),
    ) {
        Text(
            title,
            color = if (selected) PortalColors.Canvas else PortalColors.TextPrimary,
            fontSize = 15.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

@Composable
private fun SourceTile(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = modifier
            .heightIn(min = 72.dp)
            .background(if (selected) PortalColors.Cyan.copy(alpha = 0.85f) else PortalColors.GlassFill, RoundedCornerShape(14.dp))
            .border(1.dp, PortalColors.GlassBorder, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp, horizontal = 6.dp),
    ) {
        Icon(icon, contentDescription = null, tint = if (selected) PortalColors.Canvas else PortalColors.TextPrimary, modifier = Modifier.size(20.dp))
        Spacer(Modifier.height(6.dp))
        Text(
            label,
            color = if (selected) PortalColors.Canvas else PortalColors.TextPrimary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.Center,
        )
    }
}

// MARK: - Reading files and photos

/** Reads a picked file: a PDF goes through the server, a text file reads here. */
private suspend fun readPickedFile(context: android.content.Context, uri: Uri): Result<String> {
    val bytes = runCatching {
        context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
    }.getOrNull()
        ?: return Result.failure(Exception("unreadable"))
    val isPdf = context.contentResolver.getType(uri) == "application/pdf" ||
        uri.toString().lowercase().endsWith(".pdf")
    if (isPdf) {
        val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
        return try {
            val token = AuthManager.accessToken() ?: throw DocumentsException("unauthorized")
            Result.success(DocumentsApi.extract(token, "application/pdf", base64))
        } catch (e: CancellationException) {
            throw e
        } catch (e: DocumentsException) {
            Result.failure(e)
        } catch (e: Exception) {
            Result.failure(Exception("unreadable"))
        }
    }
    val text = runCatching { String(bytes, Charsets.UTF_8) }.getOrNull()
    return if (text != null && text.isNotBlank()) {
        Result.success(text)
    } else {
        Result.failure(Exception("unreadable"))
    }
}
