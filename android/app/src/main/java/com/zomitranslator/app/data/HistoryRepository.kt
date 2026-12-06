package com.zomitranslator.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

/** One saved translation shown in History. */
@Serializable
data class HistoryItem(
    val id: String = UUID.randomUUID().toString(),
    val sourceText: String,
    val translatedText: String,
    val sourceLanguage: String,
    val targetLanguage: String,
    val createdAt: Long = System.currentTimeMillis(),
    val isFavorite: Boolean = false,
    /** Last change (saved or favorite toggled); 0 on items saved before sync. */
    val updatedAt: Long = 0,
    val confidence: Int = 0,
    val model: String? = null,
) {
    /** When this item last changed, for merging with other devices. */
    val lastChanged: Long get() = if (updatedAt > 0) updatedAt else createdAt
}

/**
 * Translation history stored on this device (newest first, max 200). When
 * signed in, [HistorySync] keeps it the same as the account's history on
 * other devices; [deleted] remembers removals so they reach them too.
 */
object HistoryRepository {
    private const val PREFS = "zomi_history"
    private const val KEY = "items_v1"
    private const val DELETED_KEY = "deleted_v1"
    private const val MAX_ITEMS = 200

    private val json = Json { ignoreUnknownKeys = true }
    private var appContext: Context? = null

    private val _items = MutableStateFlow<List<HistoryItem>>(emptyList())
    val items: StateFlow<List<HistoryItem>> = _items.asStateFlow()

    /** Sync key -> when the user removed it (ms). */
    var deleted: Map<String, Long> = emptyMap()
        private set

    /** Called after every change the user makes (history sync listens). */
    var onLocalChange: (() -> Unit)? = null

    fun initialize(context: Context) {
        if (appContext != null) return
        appContext = context.applicationContext
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        _items.value = prefs.getString(KEY, null)
            ?.let { runCatching { json.decodeFromString<List<HistoryItem>>(it) }.getOrNull() }.orEmpty()
        deleted = prefs.getString(DELETED_KEY, null)
            ?.let { runCatching { json.decodeFromString<Map<String, Long>>(it) }.getOrNull() }.orEmpty()
    }

    fun save(item: HistoryItem) {
        val key = cacheKey(item.sourceText, item.targetLanguage)
        val existing = _items.value.firstOrNull { cacheKey(it.sourceText, it.targetLanguage) == key }
        val now = System.currentTimeMillis()
        val saved = item.copy(isFavorite = existing?.isFavorite ?: false, updatedAt = maxOf(now, item.createdAt))
        val updated = listOf(saved) + _items.value.filterNot { cacheKey(it.sourceText, it.targetLanguage) == key }
        _items.value = updated.take(MAX_ITEMS)
        persist()
        onLocalChange?.invoke()
    }

    fun lookup(text: String, target: String): HistoryItem? {
        val key = cacheKey(text, target)
        return _items.value.firstOrNull { cacheKey(it.sourceText, it.targetLanguage) == key }
    }

    fun remove(id: String) {
        val now = System.currentTimeMillis()
        val removed = _items.value.filter { it.id == id }
        deleted = HistorySyncMerge.trimDeleted(deleted + removed.associate { HistorySyncMerge.syncKey(it) to now })
        _items.value = _items.value.filterNot { it.id == id }
        persist()
        onLocalChange?.invoke()
    }

    fun toggleFavorite(id: String) {
        val now = System.currentTimeMillis()
        _items.value = _items.value.map {
            if (it.id == id) it.copy(isFavorite = !it.isFavorite, updatedAt = now) else it
        }
        persist()
        onLocalChange?.invoke()
    }

    fun clear() {
        val now = System.currentTimeMillis()
        deleted = HistorySyncMerge.trimDeleted(deleted + _items.value.associate { HistorySyncMerge.syncKey(it) to now })
        _items.value = emptyList()
        persist()
        onLocalChange?.invoke()
    }

    /** Replaces local history with the result of merging with the account. */
    fun applySynced(items: List<HistoryItem>, deleted: Map<String, Long>) {
        _items.value = items.take(MAX_ITEMS)
        this.deleted = deleted
        persist()
    }

    private fun cacheKey(text: String, target: String) = "$target::${text.trim().lowercase()}"

    private fun persist() {
        val context = appContext ?: return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY, json.encodeToString(_items.value))
            .putString(DELETED_KEY, json.encodeToString(deleted))
            .apply()
    }
}
