package com.zomitranslator.app.ui.screens

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.Coverage
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.HistoryItem
import com.zomitranslator.app.data.HistoryRepository
import com.zomitranslator.app.data.PortalApi
import com.zomitranslator.app.data.ResultSource
import com.zomitranslator.app.data.ServiceNoticeException
import com.zomitranslator.app.data.SessionExpiredException
import com.zomitranslator.app.data.TranslateHandoff
import com.zomitranslator.app.data.TranslatePrefs
import com.zomitranslator.app.data.WordLimitException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException

data class TranslateUiState(
    val input: String = "",
    val output: String = "",
    val zomiToEnglish: Boolean = true,
    val isTranslating: Boolean = false,
    /** True while an automatic retry reconnects after a network blip. */
    val isConnecting: Boolean = false,
    /** Where the shown result came from; null while there is none. */
    val source: ResultSource? = null,
    /** Verified words found in an AI sentence ("Verified words: 5 of 7"). */
    val coverage: Coverage? = null,
    /** The text the shown result belongs to (it stays still while editing). */
    val resultFor: String = "",
    /** Alternative renderings for words with several common senses. */
    val alternatives: List<String> = emptyList(),
    /** Server confidence (0–100) of an AI result. */
    val confidence: Int = 0,
    /** The server's Zomi check could not confirm the answer. */
    val needsReview: Boolean = false,
    val error: String? = null,
    /** True when [error] is the friendly daily-allowance note. */
    val isLimitNotice: Boolean = false,
    /** Remaining free AI words today, shown once more than half is used. */
    val freeWordsLeft: Int? = null,
) {
    val targetLanguage: String get() = if (zomiToEnglish) "english" else "zomi"
    val sourceLanguage: String get() = if (zomiToEnglish) "zomi" else "english"
    val sourceLabel: String get() = if (zomiToEnglish) "Zomi" else "English"
    val targetLabel: String get() = if (zomiToEnglish) "English" else "Zomi"
    val isVerifiedWord: Boolean get() = source == ResultSource.VERIFIED

    /** How sure the app is about the shown result, for the label above it. */
    val confidenceLevel: ConfidenceLevel? get() {
        if (output.isEmpty() || error != null || isTranslating || isStale) return null
        return when (source) {
            null -> null
            ResultSource.VERIFIED -> ConfidenceLevel.VERIFIED
            ResultSource.OFFLINE -> ConfidenceLevel.SAVED
            ResultSource.AI -> when {
                confidence <= 0 -> null
                needsReview || confidence < 65 -> ConfidenceLevel.LOW
                confidence >= 85 -> if ((coverage?.verified ?: 0) > 0) ConfidenceLevel.HIGH_CHECKED else ConfidenceLevel.HIGH
                else -> ConfidenceLevel.MEDIUM
            }
        }
    }

    /** The result no longer matches the text (the user kept editing). */
    val isStale: Boolean get() = output.isNotEmpty() && resultFor.isNotEmpty() && resultFor != input.trim()

    /** The Translate button is useful: there's text and no current result for it. */
    val canTranslate: Boolean get() = input.isNotBlank() && !isTranslating && (output.isEmpty() || isStale || error != null)
}

/**
 * Translate state, shared by the Translate tab and the quick panel.
 *
 * When translation happens (the same on every platform):
 * - single dictionary words appear instantly as you type (verified, offline);
 * - sentences translate only with the Translate button or the keyboard's Go key;
 * - pasted text translates at once, because it's already complete.
 */
/** The label shown above a translation result, the same on every platform. */
enum class ConfidenceLevel(val title: String) {
    VERIFIED("Verified · from the Zomi dictionary"),
    HIGH_CHECKED("High confidence · checked with the Zomi dictionary"),
    HIGH("High confidence"),
    MEDIUM("Medium confidence"),
    LOW("Low confidence"),
    SAVED("Saved on this device"),
}

class TranslateViewModel : ViewModel() {

    private val _uiState = MutableStateFlow(TranslateUiState(zomiToEnglish = TranslatePrefs.zomiToEnglish))
    val uiState: StateFlow<TranslateUiState> = _uiState.asStateFlow()

    private var translateJob: Job? = null
    private var historyJob: Job? = null

    private fun maxChars() = if (AuthManager.user.value == null) GUEST_MAX_CHARS else MAX_CHARS

    fun onInputChange(value: String) {
        val previous = _uiState.value.input
        val limited = value.take(maxChars())
        _uiState.update { it.copy(input = limited, error = null, isLimitNotice = false) }
        val text = limited.trim()
        if (text.isEmpty()) {
            reset()
            return
        }
        if (showInstant(text)) return
        // An instant word result no longer fits once the text grows into a sentence.
        val state = _uiState.value
        if (state.source == ResultSource.VERIFIED && state.resultFor != text && state.coverage == null && !state.isTranslating) {
            _uiState.update { it.copy(output = "", source = null, alternatives = emptyList(), resultFor = "") }
        }
        if (looksPasted(previous, limited)) translateNow()
    }

    /** Text from the paste button, the share sheet or selected text: translate now. */
    fun onPaste(text: String) {
        val clean = text.trim().take(maxChars())
        if (clean.isEmpty()) return
        _uiState.update { it.copy(input = clean, error = null, isLimitNotice = false) }
        translateNow()
    }

    /** Text handed over from another app; picks the direction when it's clear. */
    fun receive(handoff: TranslateHandoff) {
        val zomiToEnglish = handoff.zomiToEnglish
            ?: DictionaryRepository.guessIsZomi(handoff.text)
            ?: _uiState.value.zomiToEnglish
        if (zomiToEnglish != _uiState.value.zomiToEnglish) {
            TranslatePrefs.zomiToEnglish = zomiToEnglish
            _uiState.update { it.copy(zomiToEnglish = zomiToEnglish) }
        }
        onPaste(handoff.text)
    }

    fun swapDirection() {
        _uiState.update { state ->
            val canReverse = state.output.isNotEmpty() && state.error == null && !state.isStale && !state.isTranslating
            state.copy(
                zomiToEnglish = !state.zomiToEnglish,
                input = if (canReverse) state.output else state.input,
                output = if (canReverse) state.input.trim() else "",
                resultFor = if (canReverse) state.output.trim() else "",
                alternatives = emptyList(),
                source = if (canReverse) state.source else null,
                coverage = null, confidence = 0, needsReview = false,
                error = null,
                isLimitNotice = false,
            )
        }
        TranslatePrefs.zomiToEnglish = _uiState.value.zomiToEnglish
        translateJob?.cancel()
        _uiState.update { it.copy(isTranslating = false, isConnecting = false) }
        if (_uiState.value.output.isEmpty()) _uiState.value.input.trim().takeIf { it.isNotEmpty() }?.let { showInstant(it) }
    }

    fun clear() {
        translateJob?.cancel()
        historyJob?.cancel()
        _uiState.update {
            TranslateUiState(zomiToEnglish = it.zomiToEnglish, freeWordsLeft = it.freeWordsLeft)
        }
    }

    /** Translate button or keyboard Go. */
    fun translateNow() = translate(force = false)

    fun retry() = translate(force = true)

    private fun reset() {
        translateJob?.cancel()
        historyJob?.cancel()
        _uiState.update {
            it.copy(
                output = "", alternatives = emptyList(), error = null, isLimitNotice = false,
                isTranslating = false, isConnecting = false, source = null, coverage = null, confidence = 0, needsReview = false, resultFor = "",
            )
        }
    }

    /** A jump of several words at once is a paste, not typing or a keyboard suggestion. */
    private fun looksPasted(previous: String, current: String): Boolean {
        val added = current.length - previous.length
        if (added < 15) return false
        val inserted = if (current.startsWith(previous)) current.substring(previous.length) else current
        return inserted.trim().split(Regex("\\s+")).size >= 3
    }

    /** Verified dictionary answer with no network. Returns true on a hit. */
    private fun showInstant(text: String): Boolean {
        val state = _uiState.value
        val hit = DictionaryRepository.instantTranslation(text, state.zomiToEnglish) ?: return false
        translateJob?.cancel()
        _uiState.update {
            it.copy(
                output = hit.first,
                alternatives = hit.second,
                source = ResultSource.VERIFIED,
                coverage = null, confidence = 0, needsReview = false,
                resultFor = text,
                isTranslating = false,
                isConnecting = false,
                error = null,
                isLimitNotice = false,
            )
        }
        saveWhenSettled(text, hit.first, state)
        return true
    }

    private fun saveWhenSettled(source: String, translated: String, state: TranslateUiState) {
        historyJob?.cancel()
        historyJob = viewModelScope.launch {
            delay(1200)
            if (_uiState.value.input.trim() != source) return@launch
            HistoryRepository.save(
                HistoryItem(
                    sourceText = source,
                    translatedText = translated,
                    sourceLanguage = state.sourceLanguage,
                    targetLanguage = state.targetLanguage,
                )
            )
        }
    }

    private fun translate(force: Boolean) {
        val state = _uiState.value
        val text = state.input.trim()
        if (text.isEmpty()) return
        if (showInstant(text)) return
        if (!force && state.resultFor == text && state.output.isNotEmpty() && state.error == null) return
        if (!force && state.isTranslating) return

        translateJob?.cancel()
        translateJob = viewModelScope.launch {
            val cached = HistoryRepository.lookup(text, state.targetLanguage)
            _uiState.update {
                it.copy(
                    isTranslating = cached == null,
                    isConnecting = false,
                    error = null,
                    isLimitNotice = false,
                    output = cached?.translatedText ?: "",
                    resultFor = if (cached != null) text else "",
                    alternatives = emptyList(),
                    source = if (cached != null) ResultSource.OFFLINE else null,
                    coverage = null, confidence = 0, needsReview = false,
                )
            }
            try {
                val streamed = StringBuilder()
                val result = withContext(Dispatchers.IO) {
                    PortalApi.streamTranslation(
                        token = AuthManager.accessToken(),
                        anonymousId = AuthManager.anonymousId(),
                        text = text,
                        sourceLanguage = state.sourceLanguage,
                        targetLanguage = state.targetLanguage,
                        onConnecting = { _uiState.update { it.copy(isConnecting = true) } },
                        onDelta = { piece ->
                            // A saved result stays still; the stream only fills an empty card.
                            if (cached != null) return@streamTranslation
                            streamed.append(piece)
                            val shown = streamed.toString()
                            _uiState.update { it.copy(output = shown, resultFor = text, isTranslating = false, isConnecting = false) }
                        },
                        onUsage = { usage ->
                            if (usage.signedIn) {
                                _uiState.update { it.copy(freeWordsLeft = null) }
                            } else if (usage.wordsUsed >= 0 && usage.wordLimit > 0) {
                                val left = (usage.wordLimit - usage.wordsUsed).coerceAtLeast(0)
                                _uiState.update { it.copy(freeWordsLeft = if (usage.wordsUsed * 2 > usage.wordLimit) left else null) }
                            }
                        },
                    )
                }
                _uiState.update {
                    it.copy(
                        output = result.text,
                        resultFor = text,
                        alternatives = result.alternatives,
                        source = result.source,
                        coverage = result.coverage?.takeIf { c -> result.source == ResultSource.AI && c.isUseful },
                        confidence = result.confidence,
                        needsReview = result.needsReview,
                        isTranslating = false,
                        isConnecting = false,
                    )
                }
                HistoryRepository.save(
                    HistoryItem(
                        sourceText = text,
                        translatedText = result.text,
                        sourceLanguage = state.sourceLanguage,
                        targetLanguage = state.targetLanguage,
                    )
                )
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                val (message, isLimit) = when (e) {
                    is WordLimitException -> (e.message ?: "") to true
                    is ServiceNoticeException, is SessionExpiredException -> (e.message ?: "") to false
                    is IOException -> "You're offline. Dictionary words still work. Reconnect for sentences." to false
                    else -> "Translation didn't come through. Please try again." to false
                }
                _uiState.update {
                    it.copy(
                        isTranslating = false,
                        isConnecting = false,
                        output = cached?.translatedText ?: "",
                        resultFor = if (cached != null) text else "",
                        source = if (cached != null) ResultSource.OFFLINE else null,
                        error = if (cached != null) null else message,
                        isLimitNotice = isLimit,
                        freeWordsLeft = if (isLimit) 0 else it.freeWordsLeft,
                    )
                }
            }
        }
    }

    /** Promotes an alternative rendering to the main translation. */
    fun promoteAlternative(alternative: String) {
        val current = _uiState.value
        if (alternative.isEmpty() || !current.alternatives.contains(alternative)) return
        _uiState.update { state ->
            state.copy(
                output = alternative,
                alternatives = state.alternatives.map { if (it == alternative) state.output else it },
            )
        }
    }

    companion object {
        const val MAX_CHARS = 5000
        const val GUEST_MAX_CHARS = 500
    }
}
