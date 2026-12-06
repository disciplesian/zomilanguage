package com.zomitranslator.app.data

import android.util.Log
import io.ktor.client.call.body
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import java.security.MessageDigest

/** Merge rules shared with the iPhone app and the website. */
object HistorySyncMerge {
    const val MAX_ITEMS = 200
    const val MAX_DELETED = 500

    /** SHA-256 of "target::trimmed lowercased source", as hex. */
    fun syncKey(source: String, target: String): String {
        val normalized = "$target::${source.trim().lowercase()}"
        val digest = MessageDigest.getInstance("SHA-256").digest(normalized.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun syncKey(item: HistoryItem): String = syncKey(item.sourceText, item.targetLanguage)

    fun trimDeleted(deleted: Map<String, Long>): Map<String, Long> =
        if (deleted.size <= MAX_DELETED) deleted
        else deleted.entries.sortedByDescending { it.value }.take(MAX_DELETED).associate { it.key to it.value }

    fun merge(
        local: List<HistoryItem>, localDeleted: Map<String, Long>,
        remote: List<HistoryItem>, remoteDeleted: Map<String, Long>,
    ): Pair<List<HistoryItem>, Map<String, Long>> {
        val deleted = localDeleted.toMutableMap()
        remoteDeleted.forEach { (key, at) -> if ((deleted[key] ?: 0) < at) deleted[key] = at }
        val byKey = LinkedHashMap<String, HistoryItem>()
        for (item in local + remote) {
            val key = syncKey(item)
            val existing = byKey[key]
            if (existing != null && existing.lastChanged >= item.lastChanged) continue
            byKey[key] = item
        }
        val items = byKey
            .filter { (key, item) -> (deleted[key] ?: return@filter true) < item.lastChanged }
            .values
            .sortedByDescending { it.createdAt }
            .take(MAX_ITEMS)
        return items to trimDeleted(deleted)
    }
}

@Serializable
private data class WireTranslation(
    val key: String,
    val sourceText: String,
    val translatedText: String,
    val sourceLanguage: String = "english",
    val targetLanguage: String = "zomi",
    val confidence: Double = 0.0,
    val model: String? = null,
    val createdAt: Long,
    val updatedAt: Long = 0,
    val isFavorite: Boolean = false,
)

@Serializable
private data class WireDeletion(val key: String, val deletedAt: Long)

@Serializable
private data class SyncPushBody(val translations: List<WireTranslation>, val deleted: List<WireDeletion>)

/**
 * Keeps a signed-in user's history the same on Android, iPhone and the
 * website: pulls the account's history, merges, saves, then pushes back.
 * Runs on sign-in, when the app comes back to the front, and shortly after
 * each change.
 */
object HistorySync {
    private const val TAG = "HistorySync"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val mutex = Mutex()
    private var debounceJob: Job? = null
    private var started = false

    fun start() {
        if (started) return
        started = true
        HistoryRepository.onLocalChange = { schedule() }
        scope.launch {
            AuthManager.user.map { it?.id }.distinctUntilChanged().collect { id ->
                if (id != null) syncNow()
            }
        }
    }

    fun onAppResumed() {
        if (AuthManager.user.value != null) scope.launch { syncNow() }
    }

    private fun schedule() {
        if (AuthManager.user.value == null) return
        debounceJob?.cancel()
        debounceJob = scope.launch {
            delay(1500)
            syncNow()
        }
    }

    suspend fun syncNow() {
        if (AuthManager.user.value == null) return
        mutex.withLock {
            val token = AuthManager.accessToken() ?: return
            try {
                val remote: JsonObject = PortalHttp.client.post("${AppConfig.API_BASE_URL}/api/sync/pull") {
                    header(HttpHeaders.Authorization, "Bearer $token")
                    contentType(ContentType.Application.Json)
                    setBody(JsonObject(emptyMap()))
                }.body()

                val remoteItems = (remote["translations"] as? JsonArray).orEmpty().mapNotNull { element ->
                    runCatching { PortalHttp.json.decodeFromJsonElement<WireTranslation>(element) }.getOrNull()
                        ?.takeIf { it.sourceText.isNotBlank() && it.translatedText.isNotBlank() }
                        ?.let {
                            HistoryItem(
                                id = it.key,
                                sourceText = it.sourceText,
                                translatedText = it.translatedText,
                                sourceLanguage = it.sourceLanguage,
                                targetLanguage = it.targetLanguage,
                                createdAt = it.createdAt,
                                isFavorite = it.isFavorite,
                                updatedAt = if (it.updatedAt > 0) it.updatedAt else it.createdAt,
                                confidence = it.confidence.toInt(),
                                model = it.model,
                            )
                        }
                }
                val remoteDeleted = mutableMapOf<String, Long>()
                (remote["deleted"] as? JsonArray).orEmpty().forEach { element ->
                    runCatching { PortalHttp.json.decodeFromJsonElement<WireDeletion>(element) }.getOrNull()
                        ?.takeIf { it.deletedAt > 0 }
                        ?.let { if ((remoteDeleted[it.key] ?: 0) < it.deletedAt) remoteDeleted[it.key] = it.deletedAt }
                }

                val (items, deleted) = HistorySyncMerge.merge(
                    HistoryRepository.items.value, HistoryRepository.deleted,
                    remoteItems, remoteDeleted,
                )
                HistoryRepository.applySynced(items, deleted)

                PortalHttp.client.post("${AppConfig.API_BASE_URL}/api/sync/push") {
                    header(HttpHeaders.Authorization, "Bearer $token")
                    contentType(ContentType.Application.Json)
                    setBody(
                        SyncPushBody(
                            translations = items.map {
                                WireTranslation(
                                    key = HistorySyncMerge.syncKey(it),
                                    sourceText = it.sourceText,
                                    translatedText = it.translatedText,
                                    sourceLanguage = it.sourceLanguage,
                                    targetLanguage = it.targetLanguage,
                                    confidence = it.confidence.toDouble(),
                                    model = it.model,
                                    createdAt = it.createdAt,
                                    updatedAt = it.lastChanged,
                                    isFavorite = it.isFavorite,
                                )
                            },
                            deleted = deleted.map { WireDeletion(it.key, it.value) },
                        )
                    )
                }
                Log.d(TAG, "history_sync ok items=${items.size} deleted=${deleted.size}")
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                // Offline or server busy: the next change, sign-in or app open retries.
                Log.w(TAG, "history_sync failed ${e.javaClass.simpleName}")
            }
        }
    }
}
