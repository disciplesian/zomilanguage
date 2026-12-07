package com.zomitranslator.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Remembers the last translation direction (Zomi → English by default). */
object TranslatePrefs {
    private const val PREFS = "translate_prefs"
    private const val KEY_DIRECTION = "zomi_to_english"

    private var appContext: Context? = null

    fun initialize(context: Context) {
        if (appContext == null) appContext = context.applicationContext
    }

    var zomiToEnglish: Boolean
        get() = appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            ?.getBoolean(KEY_DIRECTION, true) ?: true
        set(value) {
            appContext?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                ?.edit()?.putBoolean(KEY_DIRECTION, value)?.apply()
        }
}

/** Text handed to the translator from outside (share sheet, selected text,
 *  the quick panel's "Open in app"). The Translate screen consumes it once. */
data class TranslateHandoff(val text: String, val zomiToEnglish: Boolean?)

object TranslateInbox {
    private val _pending = MutableStateFlow<TranslateHandoff?>(null)
    val pending: StateFlow<TranslateHandoff?> = _pending.asStateFlow()

    fun send(handoff: TranslateHandoff) {
        _pending.value = handoff
    }

    fun take(): TranslateHandoff? {
        val value = _pending.value
        _pending.value = null
        return value
    }
}
