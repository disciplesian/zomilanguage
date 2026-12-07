package com.zomitranslator.app.data

import android.content.Context
import android.util.Log
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import java.io.File

/**
 * Learn progress on this phone, merged with the account when signed in:
 * pulled once per sign-in, pushed about 2 s after each change. Same card keys
 * as the iPhone app and the website, so a streak and flashcard boxes follow
 * the person between devices.
 */
object LearnStore {
    private const val TAG = "LearnStore"
    private const val FILE_NAME = "learn-progress-v1.json"

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val mutex = Mutex()
    private var file: File? = null
    private var pushJob: Job? = null
    private var pulledFor: String? = null
    private var started = false

    private val _progress = MutableStateFlow(LearnProgress.EMPTY)
    val progress: StateFlow<LearnProgress> = _progress.asStateFlow()

    private val _today = MutableStateFlow(LearnRules.localDay())
    val today: StateFlow<String> = _today.asStateFlow()

    fun initialize(context: Context) {
        if (started) return
        started = true
        val f = File(context.applicationContext.filesDir, FILE_NAME)
        file = f
        _progress.value = runCatching {
            if (f.exists()) LearnRules.sanitize(PortalHttp.json.parseToJsonElement(f.readText())) else LearnProgress.EMPTY
        }.getOrDefault(LearnProgress.EMPTY)

        scope.launch {
            AuthManager.user.map { it?.id }.distinctUntilChanged().collect { id ->
                if (id == null) {
                    pulledFor = null
                    pushJob?.cancel()
                } else {
                    pull(id)
                }
            }
        }
    }

    // Derived values

    fun streak(p: LearnProgress = _progress.value, today: String = _today.value): Int = LearnRules.streak(p.days, today)
    fun todayXp(p: LearnProgress = _progress.value, today: String = _today.value): Int = p.days[today] ?: 0
    fun learnedCount(p: LearnProgress = _progress.value): Int = p.cards.values.count { it.box >= 2 }

    fun refreshDay() {
        val d = LearnRules.localDay()
        if (d != _today.value) _today.value = d
    }

    // Actions

    /** One flashcard answer: moves the card and earns 2 points (1 when missed). */
    fun recordReview(wordId: String, correct: Boolean) = update { p ->
        val cards = p.cards.toMutableMap()
        cards[wordId] = LearnRules.review(cards[wordId], correct, LearnRules.nowMs())
        addXp(p.copy(cards = cards), if (correct) 2 else 1)
    }

    /** A finished quiz: 1 point per right answer plus 5 for finishing. */
    fun recordQuiz(correctIds: List<String>, wrongIds: List<String>, total: Int) = update { p ->
        val now = LearnRules.nowMs()
        val cards = p.cards.toMutableMap()
        // A miss sends the word back to learning; a right answer only introduces
        // it, so the quiz never skips spaced review.
        wrongIds.forEach { cards[it] = LearnRules.review(cards[it], false, now) }
        correctIds.forEach { if (cards[it] == null) cards[it] = LearnRules.review(null, true, now) }
        val pct = if (total > 0) Math.round(correctIds.size * 100.0 / total).toInt() else 0
        addXp(p.copy(cards = cards, quizBest = maxOf(p.quizBest, pct)), correctIds.size + 5)
    }

    private fun addXp(p: LearnProgress, xp: Int): LearnProgress {
        val day = LearnRules.localDay()
        val days = p.days.toMutableMap()
        days[day] = (days[day] ?: 0) + xp
        return p.copy(xp = p.xp + xp, days = days)
    }

    private fun update(fn: (LearnProgress) -> LearnProgress) {
        refreshDay()
        var next = fn(_progress.value)
        val s = LearnRules.streak(next.days, LearnRules.localDay())
        if (s > next.best) next = next.copy(best = s)
        apply(next)
        schedulePush()
    }

    private fun apply(next: LearnProgress) {
        _progress.value = next
        val f = file ?: return
        val text = LearnRules.toJson(next).toString()
        scope.launch(Dispatchers.IO) {
            runCatching {
                val tmp = File(f.parentFile, "$FILE_NAME.tmp")
                tmp.writeText(text)
                if (!tmp.renameTo(f)) { f.writeText(text); tmp.delete() }
            }
        }
    }

    // Sync

    private suspend fun pull(userId: String) {
        if (pulledFor == userId) return
        mutex.withLock {
            val token = AuthManager.accessToken() ?: return
            try {
                val res: JsonObject = withContext(Dispatchers.IO) {
                    PortalHttp.client.get("${AppConfig.API_BASE_URL}/api/learn/progress") {
                        header(HttpHeaders.Authorization, "Bearer $token")
                    }.body()
                }
                pulledFor = userId
                val merged = LearnRules.merge(_progress.value, LearnRules.sanitize(res["progress"]))
                apply(merged)
                Log.d(TAG, "learn_sync pull ok cards=${merged.cards.size}")
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w(TAG, "learn_sync pull failed ${e.javaClass.simpleName}")
                return
            }
        }
        // Send anything this phone had before signing in.
        schedulePush()
    }

    private fun schedulePush() {
        if (AuthManager.user.value == null) return
        pushJob?.cancel()
        pushJob = scope.launch {
            delay(2000)
            mutex.withLock {
                val token = AuthManager.accessToken() ?: return@withLock
                try {
                    val body = buildJsonObject { put("progress", LearnRules.toJson(_progress.value)) }
                    val res: JsonObject = withContext(Dispatchers.IO) {
                        PortalHttp.client.put("${AppConfig.API_BASE_URL}/api/learn/progress") {
                            header(HttpHeaders.Authorization, "Bearer $token")
                            contentType(ContentType.Application.Json)
                            setBody(body)
                        }.body()
                    }
                    apply(LearnRules.merge(_progress.value, LearnRules.sanitize(res["progress"])))
                    Log.d(TAG, "learn_sync push ok")
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (e: Exception) {
                    // Offline or busy: the next answer or sign-in retries.
                    Log.w(TAG, "learn_sync push failed ${e.javaClass.simpleName}")
                }
            }
        }
    }
}
