package com.zomitranslator.app.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.util.Calendar
import java.util.TimeZone

@Serializable
data class LearnWord(
    val id: String,
    val english: String,
    val zomi: String,
    val pos: String? = null,
    val topic: String? = null,
)

@Serializable
private data class LearnPool(val stride: Int? = null, val words: List<LearnWord> = emptyList())

/**
 * Word of the day from the bundled learn-words.json. Same pick as iPhone, the
 * Watch and the website: pool[(daysSince 2024-01-01 × stride) % count], counted
 * on the local calendar date, so every device shows the same word on the same day.
 */
object WordOfDay {
    private val json = Json { ignoreUnknownKeys = true }

    @Volatile
    private var pool: LearnPool? = null

    private fun load(context: Context): LearnPool {
        pool?.let { return it }
        val loaded = runCatching {
            val raw = context.applicationContext.assets.open("learn-words.json").bufferedReader().use { it.readText() }
            json.decodeFromString<LearnPool>(raw)
        }.getOrDefault(LearnPool())
        pool = loaded
        return loaded
    }

    /** Days from 2024-01-01 to the local calendar date of [millis]. */
    fun dayIndex(millis: Long = System.currentTimeMillis()): Long {
        val local = Calendar.getInstance().apply { timeInMillis = millis }
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            clear()
            set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH))
        }
        val epoch = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            clear()
            set(2024, Calendar.JANUARY, 1)
        }
        return (utc.timeInMillis - epoch.timeInMillis) / 86_400_000L
    }

    /** Milliseconds until the next local midnight, when the word changes. */
    fun millisUntilMidnight(now: Long = System.currentTimeMillis()): Long {
        val next = Calendar.getInstance().apply {
            timeInMillis = now
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 5)
            set(Calendar.MILLISECOND, 0)
        }
        return (next.timeInMillis - now).coerceAtLeast(60_000L)
    }

    fun word(context: Context, millis: Long = System.currentTimeMillis()): LearnWord? {
        val p = load(context)
        val n = p.words.size
        if (n == 0) return null
        val stride = (p.stride ?: 37).toLong()
        val i = (((dayIndex(millis) * stride) % n) + n) % n
        return p.words[i.toInt()]
    }
}
