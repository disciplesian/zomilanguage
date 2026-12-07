package com.zomitranslator.app.data

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * Reads English aloud with the phone's own voice. Zomi has no phone voice, so
 * Zomi audio comes only from recordings (added later by admins).
 */
object Speaker {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var pending: String? = null

    fun speakEnglish(context: Context, text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        val engine = tts
        if (engine != null && ready) {
            engine.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "zomi-speak")
            return
        }
        pending = clean
        if (engine != null) return
        tts = TextToSpeech(context.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale.US
                ready = true
                pending?.let { tts?.speak(it, TextToSpeech.QUEUE_FLUSH, null, "zomi-speak") }
            } else {
                tts?.shutdown()
                tts = null
            }
            pending = null
        }
    }

    fun stop() {
        tts?.stop()
    }
}
