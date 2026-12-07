package com.zomitranslator.app.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DocumentScanner
import androidx.compose.material.icons.outlined.DocumentScanner
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.DocumentsApi
import com.zomitranslator.app.data.DocumentsException
import com.zomitranslator.app.data.TranslateHandoff
import com.zomitranslator.app.data.TranslateInbox
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.io.File

/** One line read from the photo, with its translation when done. */
private data class CameraLine(
    val id: Int,
    val source: String,
    var translation: String? = null,
    var sourceKind: com.zomitranslator.app.data.ResultSource? = null,
)

/** Point at a sign, letter or notice: each line is read from the photo and
 *  translated, one line at a time. Photos from the library work too.
 *  Done sends the whole translation back to the Translate screen. */
@Composable
fun CameraTranslateScreen(
    isZomiToEnglishInitially: Boolean,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptics = LocalHapticFeedback.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var isZomiToEnglish by remember { mutableStateOf(isZomiToEnglishInitially) }
    var hasCamera by remember { mutableStateOf(true) }
    var permissionDenied by remember { mutableStateOf(false) }
    var capturedBitmap by remember { mutableStateOf<android.graphics.Bitmap?>(null) }
    var isReading by remember { mutableStateOf(false) }
    var lines by remember { mutableStateOf(listOf<CameraLine>()) }
    var translatingLineId by remember { mutableStateOf(0) }
    var errorText by remember { mutableStateOf<String?>(null) }
    val imageCapture = remember { ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build() }
    var translateJob by remember { mutableStateOf<Job?>(null) }
    var mode by remember { mutableStateOf(ScanMode.load(context)) }
    var selectedWord by remember { mutableStateOf<String?>(null) }
    var locked by remember { mutableStateOf(false) }
    val clipboard = androidx.compose.ui.platform.LocalClipboardManager.current
    var copied by remember { mutableStateOf(false) }
    val lifecycleOwner = LocalLifecycleOwner.current
    var previewView by remember { mutableStateOf<PreviewView?>(null) }

    // Live text: lines are read on the phone as you point; only a tapped line is translated.
    val cameraPrefs = remember { context.getSharedPreferences("zomi_camera", android.content.Context.MODE_PRIVATE) }
    var liveTextOn by remember { mutableStateOf(cameraPrefs.getBoolean("live_text", true)) }
    var liveLines by remember { mutableStateOf(listOf<LiveTextLine>()) }
    var liveFrame by remember { mutableStateOf(0 to 0) }
    var liveResult by remember { mutableStateOf<CameraLine?>(null) }
    var liveJob by remember { mutableStateOf<Job?>(null) }
    var liveCopied by remember { mutableStateOf(false) }
    val analysisExecutor = remember { java.util.concurrent.Executors.newSingleThreadExecutor() }
    val liveAnalyzer = remember {
        LiveTextAnalyzer { found, w, h ->
            liveLines = found
            liveFrame = w to h
        }
    }
    DisposableEffect(Unit) {
        onDispose {
            liveAnalyzer.close()
            analysisExecutor.shutdown()
        }
    }
    val liveActive = liveTextOn && capturedBitmap == null && !permissionDenied && hasCamera
    androidx.compose.runtime.LaunchedEffect(liveActive) {
        liveAnalyzer.enabled = liveActive
        if (!liveActive) {
            liveLines = emptyList()
            liveJob?.cancel()
            liveResult = null
        }
    }
    androidx.compose.runtime.LaunchedEffect(isZomiToEnglish, mode) {
        liveJob?.cancel()
        liveResult = null
    }

    // The real CameraX pipeline: a live preview plus one photo per shutter tap.
    var cameraProvider by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    DisposableEffect(lifecycleOwner) {
        onDispose { cameraProvider?.unbindAll() }
    }
    androidx.compose.runtime.LaunchedEffect(previewView, permissionDenied, hasCamera) {
        val pv = previewView ?: return@LaunchedEffect
        if (permissionDenied || !hasCamera) return@LaunchedEffect
        try {
            val provider = ProcessCameraProvider.getInstance(pv.context).get()
            val preview = Preview.Builder().build().also { it.setSurfaceProvider(pv.surfaceProvider) }
            val analysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
                .also { it.setAnalyzer(analysisExecutor, liveAnalyzer) }
            provider.unbindAll()
            try {
                provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, imageCapture, analysis)
            } catch (_: IllegalArgumentException) {
                // Some cameras can't run three streams at once: keep the photo flow.
                provider.unbindAll()
                provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, imageCapture)
            }
            cameraProvider = provider
        } catch (_: Exception) {
            hasCamera = false
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            translateJob?.cancel()
            val file = File(context.cacheDir, "zomi-camera-last.jpg")
            file.delete()
        }
    }

    fun friendlyMessage(code: String?): String = when (code) {
        "no_text", "read_failed", "no_speech" -> tr("No text was found. Move closer and try again.")
        "rate_limited", "TOO_MANY_REQUESTS" -> tr("You've tried a lot just now. Please wait a minute.")
        "photo_too_large", "audio_too_large", "file_too_large" -> tr("That file is too large.")
        "blocked" -> tr("This device can't use translation right now.")
        else -> tr("That didn't work. Please try again.")
    }

    fun translateLive(text: String) {
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        val current = liveResult
        if (current != null && current.source == text && current.translation != null) return
        liveJob?.cancel()
        liveCopied = false
        val start = CameraLine(id = -1, source = text)
        liveResult = start
        val toEnglish = isZomiToEnglish
        val currentMode = mode
        liveJob = scope.launch {
            val hit = if (currentMode != ScanMode.TEXT) {
                com.zomitranslator.app.data.DictionaryRepository.instantTranslation(text, toEnglish)
            } else {
                null
            }
            val finished: Pair<String, com.zomitranslator.app.data.ResultSource?> = when {
                hit != null -> hit.first to com.zomitranslator.app.data.ResultSource.VERIFIED
                currentMode == ScanMode.DICTIONARY -> tr("Not in the dictionary yet.") to null
                else -> try {
                    val translation = com.zomitranslator.app.data.PortalApi.streamTranslation(
                        token = AuthManager.accessToken(),
                        anonymousId = AuthManager.anonymousId(),
                        text = text,
                        sourceLanguage = if (toEnglish) "zomi" else "english",
                        targetLanguage = if (toEnglish) "english" else "zomi",
                        onDelta = {},
                    )
                    translation.text to translation.source
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    friendlyMessage(if (e is DocumentsException) e.code else null) to null
                }
            }
            if (liveResult?.source == text) {
                liveResult = start.copy(translation = finished.first, sourceKind = finished.second)
            }
        }
    }

    fun processJpeg(jpegBase64: String) {
        translateJob?.cancel()
        errorText = null
        isReading = true
        locked = false
        selectedWord = null
        copied = false
        translatingLineId = 0
        translateJob = scope.launch {
            try {
                val token = AuthManager.accessToken()
                val result = DocumentsApi.readPhoto(token, AuthManager.anonymousId(), "image/jpeg", jpegBase64)
                val read = result.lines.mapIndexed { index, line -> CameraLine(index, line) }
                lines = read
                isReading = false
                locked = true
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                // Dictionary mode never calls the AI: words are looked up when tapped.
                if (mode == ScanMode.DICTIONARY) return@launch

                val from = if (isZomiToEnglish) "zomi" else "english"
                val to = if (isZomiToEnglish) "english" else "zomi"
                for (line in read) {
                    translatingLineId = line.id
                    var finished: Pair<String, com.zomitranslator.app.data.ResultSource>? = null
                    // Smart mode: words and short labels come straight from the verified dictionary.
                    val hit = if (mode == ScanMode.SMART) {
                        com.zomitranslator.app.data.DictionaryRepository.instantTranslation(line.source, isZomiToEnglish)
                    } else {
                        null
                    }
                    if (hit != null) {
                        line.translation = hit.first
                        line.sourceKind = com.zomitranslator.app.data.ResultSource.VERIFIED
                        lines = read.toList()
                        continue
                    }
                    try {
                        val translation = com.zomitranslator.app.data.PortalApi.streamTranslation(
                            token = AuthManager.accessToken(),
                            anonymousId = AuthManager.anonymousId(),
                            text = line.source,
                            sourceLanguage = from,
                            targetLanguage = to,
                            onDelta = {},
                        )
                        finished = translation.text to translation.source
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        finished = friendlyMessage(if (e is DocumentsException) e.code else null) to com.zomitranslator.app.data.ResultSource.AI
                    }
                    line.translation = finished.first
                    line.sourceKind = finished.second
                    lines = read.toList()
                }
                translatingLineId = 0
            } catch (e: CancellationException) {
                throw e
            } catch (e: DocumentsException) {
                isReading = false
                lines = emptyList()
                errorText = friendlyMessage(e.code)
            } catch (e: Exception) {
                isReading = false
                lines = emptyList()
                errorText = tr("That didn't work. Please try again.")
            }
        }
    }

    fun handlePhoto(uri: Uri) {
        val bitmap = readPhotoBitmap(context, uri)
        if (bitmap == null) {
            errorText = tr("That photo couldn't be read. Try another one.")
            return
        }
        capturedBitmap = bitmap
        val jpeg = encodePhotoJpeg(bitmap) ?: run {
            errorText = tr("That photo couldn't be read. Try another one.")
            return
        }
        processJpeg(jpeg)
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) handlePhoto(uri)
    }

    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionDenied = !granted
        hasCamera = granted
    }

    androidx.compose.runtime.LaunchedEffect(Unit) {
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        if (!granted) permissionLauncher.launch(Manifest.permission.CAMERA) else permissionDenied = false
    }

    fun retake() {
        translateJob?.cancel()
        lines = emptyList()
        errorText = null
        capturedBitmap = null
        translatingLineId = 0
        locked = false
        selectedWord = null
        copied = false
    }

    fun done() {
        val text = lines.filter { it.translation != null }.joinToString("\n") { "${it.source} \u2192 ${it.translation}" }
        if (text.isNotEmpty()) {
            TranslateInbox.send(TranslateHandoff(text, zomiToEnglish = isZomiToEnglish))
        }
        onClose()
    }

    Box(modifier = modifier.fillMaxSize().background(Color.Black)) {
        if (capturedBitmap == null) {
            // Viewfinder
            Column(modifier = Modifier.fillMaxSize()) {
                TopBar(isZomiToEnglish, onDirectionChange = { isZomiToEnglish = it }, onClose = onClose, onPickPhoto = {
                    photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                })
                if (permissionDenied || !hasCamera) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxWidth().weight(1f)) {
                        Text(
                            tr(if (permissionDenied) {
                                "Camera access is off. Turn it on in Settings, or choose a photo from your library."
                            } else {
                                "No camera on this device. Choose a photo from your library instead."
                            }),
                            color = Color.White.copy(alpha = 0.85f),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                            lineHeight = 21.sp,
                            modifier = Modifier.padding(horizontal = 32.dp),
                        )
                    }
                } else {
                    Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
                        AndroidView(
                            factory = { ctx ->
                                PreviewView(ctx).apply {
                                    scaleType = PreviewView.ScaleType.FILL_CENTER
                                    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                                }
                            },
                            modifier = Modifier.fillMaxSize(),
                            update = { previewView = it },
                        )
                        ScanFrame(scanning = !liveTextOn, locked = false, modifier = Modifier.fillMaxSize().padding(12.dp))
                        if (liveTextOn) {
                            val shown = liveResult
                            LiveTextHighlights(
                                lines = liveLines,
                                frameWidth = liveFrame.first,
                                frameHeight = liveFrame.second,
                                selectedText = shown?.source,
                                onTap = { translateLive(it) },
                            )
                            LiveTextChrome(
                                hasLines = liveLines.isNotEmpty(),
                                source = shown?.source,
                                translation = shown?.translation,
                                sourceKind = shown?.sourceKind,
                                copied = liveCopied,
                                onCopy = {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    clipboard.setText(androidx.compose.ui.text.AnnotatedString(shown?.translation.orEmpty()))
                                    liveCopied = true
                                },
                                onClose = {
                                    liveJob?.cancel()
                                    liveResult = null
                                },
                            )
                        }
                    }
                }
                // Shutter bar
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth().background(Color.Black.copy(alpha = 0.55f)).padding(vertical = 20.dp),
                ) {
                    ScanModePicker(mode) {
                        mode = it
                        ScanMode.save(context, it)
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        tr(mode.hint),
                        color = Color.White.copy(alpha = 0.6f),
                        fontSize = 12.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 24.dp),
                    )
                    Spacer(Modifier.height(10.dp))
                    if (!permissionDenied && hasCamera) {
                        Text(
                            tr("Hold the page flat and fill the frame."),
                            color = Color.White.copy(alpha = 0.75f),
                            fontSize = 13.sp,
                        )
                        Spacer(Modifier.height(10.dp))
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (!permissionDenied && hasCamera) {
                            IconButton(
                                onClick = {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    liveTextOn = !liveTextOn
                                    cameraPrefs.edit().putBoolean("live_text", liveTextOn).apply()
                                },
                                modifier = Modifier.size(52.dp),
                            ) {
                                Icon(
                                    if (liveTextOn) Icons.Filled.DocumentScanner else Icons.Outlined.DocumentScanner,
                                    contentDescription = tr("Live text"),
                                    tint = if (liveTextOn) PortalColors.ImmersiveMint else Color.White,
                                    modifier = Modifier.size(26.dp),
                                )
                            }
                        } else {
                            Spacer(Modifier.size(52.dp))
                        }
                        Spacer(Modifier.weight(1f))
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(76.dp)
                                .border(4.dp, Color.White, CircleShape)
                                .padding(8.dp)
                                .background(Color.White, CircleShape)
                                .clickable {
                                    if (!permissionDenied && hasCamera) {
                                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                        val file = File(context.cacheDir, "zomi-camera-capture.jpg")
                                        val options = ImageCapture.OutputFileOptions.Builder(file).build()
                                        imageCapture.takePicture(
                                            options,
                                            ContextCompat.getMainExecutor(context),
                                            object : ImageCapture.OnImageSavedCallback {
                                                override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                                                    handlePhoto(Uri.fromFile(file))
                                                }

                                                override fun onError(exception: ImageCaptureException) {
                                                    errorText = tr("That didn't work. Please try again.")
                                                }
                                            },
                                        )
                                    }
                                }
                                .semantics { contentDescription = tr("Take photo") },
                        ) {}
                        Spacer(Modifier.weight(1f))
                        IconButton(
                            onClick = { photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                            modifier = Modifier.size(52.dp),
                        ) {
                            Icon(
                                Icons.Filled.PhotoLibrary,
                                contentDescription = tr("Choose a photo"),
                                tint = Color.White,
                                modifier = Modifier.size(26.dp),
                            )
                        }
                    }
                }
            }
        } else {
            // Translated view
            Column(modifier = Modifier.fillMaxSize()) {
                TopBar(isZomiToEnglish, onDirectionChange = { isZomiToEnglish = it }, onClose = onClose, onPickPhoto = {
                    photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                })
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                ) {
                    Box(modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)) {
                        androidx.compose.foundation.Image(
                            bitmap = capturedBitmap!!.asImageBitmap(),
                            contentDescription = null,
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color.White.copy(alpha = 0.06f), RoundedCornerShape(14.dp)),
                            contentScale = androidx.compose.ui.layout.ContentScale.FillWidth,
                        )
                        if (isReading || locked) {
                            ScanFrame(
                                scanning = isReading,
                                locked = locked && !isReading,
                                modifier = Modifier.matchParentSize(),
                            )
                        }
                    }
                    if (lines.isNotEmpty()) {
                        Text(
                            tr(mode.label) + " · " + lines.size + " " + tr(if (lines.size == 1) "line" else "lines"),
                            color = Color.White.copy(alpha = 0.6f),
                            fontSize = 12.sp,
                            modifier = Modifier.padding(bottom = 8.dp),
                        )
                    }

                    if (isReading && lines.isEmpty()) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(vertical = 28.dp)) {
                            CircularProgressIndicator(color = PortalColors.ImmersiveAccent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.size(10.dp))
                            Text(tr("Reading the photo…"), color = Color.White.copy(alpha = 0.8f), fontSize = 15.sp)
                        }
                    } else if (errorText != null) {
                        Text(
                            errorText ?: "",
                            color = PortalColors.ImmersiveYellow,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                        )
                    }

                    lines.forEach { line ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 10.dp)
                                .background(Color.White.copy(alpha = 0.06f), RoundedCornerShape(14.dp))
                                .border(
                                    1.dp,
                                    if (line.translation != null) PortalColors.ImmersiveMint.copy(alpha = 0.55f) else Color.White.copy(alpha = 0.18f),
                                    RoundedCornerShape(14.dp),
                                )
                                .padding(12.dp),
                        ) {
                            if (mode == ScanMode.DICTIONARY) {
                                DictionaryWordChips(
                                    line = line.source,
                                    zomiToEnglish = isZomiToEnglish,
                                    selectedWord = selectedWord,
                                    onSelect = { selectedWord = it },
                                )
                                return@Column
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    line.source,
                                    color = Color.White.copy(alpha = 0.6f),
                                    fontSize = 13.sp,
                                    maxLines = 3,
                                    modifier = Modifier.weight(1f),
                                )
                                if (translatingLineId == line.id) {
                                    CircularProgressIndicator(color = PortalColors.ImmersiveAccent, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                                }
                            }
                            if (line.translation != null) {
                                Spacer(Modifier.height(6.dp))
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        line.translation ?: "",
                                        color = Color.White,
                                        fontSize = 17.sp,
                                        fontWeight = FontWeight.Medium,
                                        lineHeight = 24.sp,
                                        modifier = Modifier.weight(1f),
                                    )
                                    line.sourceKind?.let { SourceBadge(it) }
                                }
                            }
                        }
                    }

                    if (lines.isNotEmpty() && translatingLineId == 0 && !isReading && errorText == null) {
                        Text(
                            tr("Exports show which parts are verified and which are AI."),
                            color = Color.White.copy(alpha = 0.55f),
                            fontSize = 12.sp,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    val translated = lines.filter { it.translation != null }
                    if (mode != ScanMode.DICTIONARY && translated.isNotEmpty() && translatingLineId == 0) {
                        Spacer(Modifier.height(10.dp))
                        PillButton(tr(if (copied) "Copied" else "Copy all"), filled = false, immersive = true, modifier = Modifier.fillMaxWidth()) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            clipboard.setText(androidx.compose.ui.text.AnnotatedString(translated.joinToString("\n") { it.translation.orEmpty() }))
                            copied = true
                        }
                    }

                    if (lines.isNotEmpty() || errorText != null) {
                        Spacer(Modifier.height(12.dp))
                        Row {
                            PillButton(tr("Retake"), filled = false, immersive = true, modifier = Modifier.weight(1f)) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                retake()
                            }
                            Spacer(Modifier.size(12.dp))
                            PillButton(tr("Done"), filled = true, immersive = true, modifier = Modifier.weight(1f)) {
                                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                done()
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TopBar(
    isZomiToEnglish: Boolean,
    onDirectionChange: (Boolean) -> Unit,
    onClose: () -> Unit,
    onPickPhoto: () -> Unit,
) {
    val haptics = LocalHapticFeedback.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
    ) {
        IconButton(onClick = onClose) {
            Icon(Icons.Filled.Close, contentDescription = tr("Close"), tint = Color.White)
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .background(Color.White.copy(alpha = 0.15f), RoundedCornerShape(50)),
        ) {
            CameraPill("Zomi", selected = isZomiToEnglish) {
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onDirectionChange(true)
            }
            Icon(Icons.Filled.SwapHoriz, contentDescription = tr("Swap languages"), tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(14.dp))
            CameraPill("English", selected = !isZomiToEnglish) {
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onDirectionChange(false)
            }
        }
    }
}

@Composable
private fun CameraPill(title: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .padding(horizontal = 2.dp, vertical = 6.dp)
            .background(if (selected) PortalColors.ImmersiveAccent else Color.Transparent, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp)
            .height(30.dp),
    ) {
        Text(
            title,
            color = if (selected) PortalColors.ImmersiveOnAccent else Color.White,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

/** Decodes a picked photo, downscaled to at most 1,600 px on the long side. */
internal fun readPhotoBitmap(context: android.content.Context, uri: Uri): android.graphics.Bitmap? {
    return runCatching {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            ?: return null
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
        val bitmap = context.contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        } ?: return null
        val longest = maxOf(bitmap.width, bitmap.height)
        if (longest > 1600) {
            val scale = 1600f / longest
            android.graphics.Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt(), (bitmap.height * scale).toInt(), true)
        } else bitmap
    }.getOrNull()
}

/** Re-encodes a bitmap as JPEG for the upload. */
internal fun encodePhotoJpeg(bitmap: android.graphics.Bitmap): String? {
    return runCatching {
        val out = java.io.ByteArrayOutputStream()
        bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 82, out)
        android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP)
    }.getOrNull()
}

/** Reads a picked photo straight to JPEG base64 for the document flow. */
internal fun readPhotoJpeg(context: android.content.Context, uri: Uri): String? {
    val bitmap = readPhotoBitmap(context, uri) ?: return null
    return encodePhotoJpeg(bitmap)
}
