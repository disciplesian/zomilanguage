package com.zomitranslator.app.data

import android.content.Context
import android.content.Intent
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Base64
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

/** What the microphone is doing right now. */
sealed interface VoiceState {
    data object Idle : VoiceState
    data object Listening : VoiceState
    data object Processing : VoiceState
    /** [code]: mic_denied, no_speech, rate_limited, blocked or failed. */
    data class Failed(val code: String) : VoiceState
}

/**
 * Speak instead of typing. English uses the phone's speech recogniser; Zomi
 * speech is recorded and sent to the service (labelled Beta). Listening stops
 * by itself shortly after the person stops speaking.
 */
class SpeechRecorder(private val context: Context, private val scope: CoroutineScope) {
    private val _state = MutableStateFlow<VoiceState>(VoiceState.Idle)
    val state: StateFlow<VoiceState> = _state.asStateFlow()

    /** Words heard so far (English shows them live). */
    private val _transcript = MutableStateFlow("")
    val transcript: StateFlow<String> = _transcript.asStateFlow()

    /** Loudness 0..1 for the meter. */
    private val _level = MutableStateFlow(0f)
    val level: StateFlow<Float> = _level.asStateFlow()

    var onFinal: ((String) -> Unit)? = null

    private var recognizer: SpeechRecognizer? = null
    private var recorder: MediaRecorder? = null
    private var audioFile: File? = null
    private var meterJob: Job? = null
    private var uploadJob: Job? = null

    fun start(zomi: Boolean) {
        cancel()
        _transcript.value = ""
        _level.value = 0f
        if (!zomi && SpeechRecognizer.isRecognitionAvailable(context)) {
            startEnglish()
        } else {
            startRecording(if (zomi) "zomi" else "english")
        }
    }

    /** Stops listening and finishes with what was heard. */
    fun stop() {
        if (_state.value != VoiceState.Listening) return
        recognizer?.let {
            _state.value = VoiceState.Processing
            it.stopListening()
            return
        }
        finishRecording()
    }

    fun cancel() {
        meterJob?.cancel()
        uploadJob?.cancel()
        recognizer?.run { cancel(); destroy() }
        recognizer = null
        releaseRecorder()
        audioFile?.delete()
        audioFile = null
        _level.value = 0f
        _state.value = VoiceState.Idle
    }

    // English: the phone's recogniser.

    private fun startEnglish() {
        val engine = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = engine
        engine.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { _state.value = VoiceState.Listening }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) { _level.value = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f) }
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() { _state.value = VoiceState.Processing }
            override fun onError(error: Int) {
                val heard = _transcript.value.trim()
                recognizer?.destroy()
                recognizer = null
                if (heard.isNotEmpty()) return deliver(heard)
                _state.value = VoiceState.Failed(
                    when (error) {
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "mic_denied"
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no_speech"
                        else -> "failed"
                    },
                )
            }
            override fun onResults(results: Bundle?) {
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    .ifEmpty { _transcript.value.trim() }
                recognizer?.destroy()
                recognizer = null
                if (text.isEmpty()) _state.value = VoiceState.Failed("no_speech") else deliver(text)
            }
            override fun onPartialResults(partialResults: Bundle?) {
                partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.let {
                    if (it.isNotBlank()) _transcript.value = it
                }
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        _state.value = VoiceState.Listening
        engine.startListening(intent)
    }

    // Zomi (and English without a recogniser): record, then transcribe on the server.

    private fun startRecording(language: String) {
        val file = File(context.cacheDir, "voice-${System.currentTimeMillis()}.m4a")
        audioFile = file
        val media = (if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder())
        try {
            media.setAudioSource(MediaRecorder.AudioSource.MIC)
            media.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            media.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            media.setAudioSamplingRate(16_000)
            media.setAudioEncodingBitRate(32_000)
            media.setMaxDuration(MAX_SECONDS * 1000)
            media.setOutputFile(file.absolutePath)
            media.setOnInfoListener { _, what, _ ->
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) scope.launch { finishRecording() }
            }
            media.prepare()
            media.start()
        } catch (e: Exception) {
            media.release()
            _state.value = VoiceState.Failed(if (e is SecurityException) "mic_denied" else "failed")
            return
        }
        recorder = media
        pendingLanguage = language
        _state.value = VoiceState.Listening
        watchForSilence(media)
    }

    private var pendingLanguage = "zomi"

    /** Stops on its own about 1.6 s after the person stops speaking. */
    private fun watchForSilence(media: MediaRecorder) {
        meterJob = scope.launch {
            var heardSpeech = false
            var quietFor = 0L
            var elapsed = 0L
            while (isActive && recorder === media) {
                delay(100)
                elapsed += 100
                val amp = runCatching { media.maxAmplitude }.getOrDefault(0)
                _level.value = (amp / 12_000f).coerceIn(0f, 1f)
                if (amp > SPEECH_AMPLITUDE) {
                    heardSpeech = true
                    quietFor = 0
                } else {
                    quietFor += 100
                }
                if (heardSpeech && quietFor >= 1_600) break
                if (!heardSpeech && elapsed >= 8_000) break
            }
            if (isActive && recorder === media) finishRecording(heardSpeech)
        }
    }

    private fun finishRecording(heardSpeech: Boolean = true) {
        val media = recorder ?: return
        meterJob?.cancel()
        recorder = null
        val ok = runCatching { media.stop() }.isSuccess
        media.release()
        _level.value = 0f
        val file = audioFile
        if (!ok || file == null || !heardSpeech || file.length() < 1_000) {
            file?.delete()
            _state.value = VoiceState.Failed("no_speech")
            return
        }
        _state.value = VoiceState.Processing
        val language = pendingLanguage
        uploadJob = scope.launch {
            val result = runCatching { transcribe(file, language) }
            file.delete()
            audioFile = null
            result.fold(
                onSuccess = { (code, text) ->
                    if (text.isNotBlank()) deliver(text.trim()) else _state.value = VoiceState.Failed(code)
                },
                onFailure = { _state.value = VoiceState.Failed("failed") },
            )
        }
    }

    private fun releaseRecorder() {
        recorder?.let { runCatching { it.stop() }; it.release() }
        recorder = null
    }

    private fun deliver(text: String) {
        _transcript.value = text
        _state.value = VoiceState.Idle
        onFinal?.invoke(text)
    }

    /** Returns (error code, text); text is empty on failure. */
    private suspend fun transcribe(file: File, language: String): Pair<String, String> {
        val data = withContext(Dispatchers.IO) { Base64.encodeToString(file.readBytes(), Base64.NO_WRAP) }
        val token = runCatching { AuthManager.accessToken() }.getOrNull()
        val anonymousId = AuthManager.anonymousId()
        val response = PortalHttp.client.post("${AppConfig.API_BASE_URL}/api/media/transcribe") {
            token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
            header("X-Anonymous-Id", anonymousId)
            contentType(ContentType.Application.Json)
            setBody(TranscribeBody("audio/mp4", data, language, anonymousId))
        }
        val body = response.bodyAsText()
        val json = runCatching { PortalHttp.json.parseToJsonElement(body).jsonObject }.getOrNull()
        val text = json?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty()
        if (response.status.value in 200..299 && text.isNotBlank()) return "" to text
        val code = when (response.status.value) {
            422 -> "no_speech"
            429 -> "rate_limited"
            403 -> "blocked"
            else -> json?.get("error")?.jsonPrimitive?.contentOrNull ?: "failed"
        }
        return code to ""
    }

    private companion object {
        const val MAX_SECONDS = 45
        const val SPEECH_AMPLITUDE = 2_500
    }
}

@Serializable
private data class TranscribeBody(
    val mimeType: String,
    val data: String,
    val language: String,
    val anonymousId: String,
)
