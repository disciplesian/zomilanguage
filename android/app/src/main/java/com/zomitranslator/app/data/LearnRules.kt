package com.zomitranslator.app.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

/** One flashcard's Leitner state. Times are milliseconds since 1970. */
@Serializable
data class LearnCard(
    val box: Int,
    val due: Long,
    val seen: Int,
    val correct: Int,
    val updatedAt: Long,
)

@Serializable
data class LearnProgress(
    val cards: Map<String, LearnCard> = emptyMap(),
    val days: Map<String, Int> = emptyMap(),
    val xp: Int = 0,
    val best: Int = 0,
    val quizBest: Int = 0,
) {
    companion object { val EMPTY = LearnProgress() }
}

/**
 * Learn progress rules, ported from expo/backend/learnRules.ts (and the iPhone
 * app's LearnRules.swift) so a phone, the website and the server merge the
 * same way.
 */
object LearnRules {
    const val MAX_CARDS = 1500
    const val MAX_DAYS = 120
    val BOX_DAYS = listOf(0, 1, 3, 7, 14, 30)
    val MAX_BOX: Int get() = BOX_DAYS.size - 1
    const val DAILY_GOAL_XP = 20
    const val NEW_CARDS_PER_DAY = 10

    private const val MAX_KEY = 120
    private const val MAX_DAY_XP = 10_000
    private const val MINUTE = 60_000L
    private const val DAY = 86_400_000L
    private const val MAX_SAFE = 9_007_199_254_740_991.0
    private val DAY_PATTERN = Regex("""^\d{4}-\d{2}-\d{2}$""")

    fun nowMs(): Long = System.currentTimeMillis()

    private fun num(v: JsonElement?, lo: Double, hi: Double): Double {
        val p = v as? JsonPrimitive ?: return 0.0
        if (p.isString || p.booleanOrNull != null) return 0.0
        val d = p.doubleOrNull ?: return 0.0
        if (!d.isFinite()) return 0.0
        return max(lo, min(hi, Math.round(d).toDouble()))
    }

    private fun utcCalendar(): Calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { clear() }

    private fun parseDay(s: String): Calendar? {
        if (!DAY_PATTERN.matches(s)) return null
        val y = s.substring(0, 4).toInt()
        val m = s.substring(5, 7).toInt()
        val d = s.substring(8, 10).toInt()
        if (m !in 1..12 || d < 1) return null
        val cal = utcCalendar().apply { set(y, m - 1, 1) }
        if (d > cal.getActualMaximum(Calendar.DAY_OF_MONTH)) return null
        cal.set(Calendar.DAY_OF_MONTH, d)
        return cal
    }

    private fun format(cal: Calendar): String =
        String.format(Locale.US, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))

    /** Cleans anything that came from JSON (the server, an old local copy). */
    fun sanitize(input: JsonElement?): LearnProgress {
        val raw = input as? JsonObject ?: return LearnProgress.EMPTY
        val cardList = mutableListOf<Pair<String, LearnCard>>()
        (raw["cards"] as? JsonObject)?.forEach { (key, value) ->
            val c = value as? JsonObject ?: return@forEach
            if (key.isEmpty() || key.length > MAX_KEY) return@forEach
            val seen = num(c["seen"], 0.0, 100_000.0).toInt()
            cardList += key to LearnCard(
                box = num(c["box"], 0.0, MAX_BOX.toDouble()).toInt(),
                due = num(c["due"], 0.0, MAX_SAFE).roundToLong(),
                seen = seen,
                correct = min(seen, num(c["correct"], 0.0, 100_000.0).toInt()),
                updatedAt = num(c["updatedAt"], 0.0, MAX_SAFE).roundToLong(),
            )
        }
        val cards = cardList.sortedByDescending { it.second.updatedAt }.take(MAX_CARDS).toMap()

        val dayList = mutableListOf<Pair<String, Int>>()
        (raw["days"] as? JsonObject)?.forEach { (d, value) ->
            if (parseDay(d) == null) return@forEach
            val xp = num(value, 0.0, MAX_DAY_XP.toDouble()).toInt()
            if (xp > 0) dayList += d to xp
        }
        val days = dayList.sortedByDescending { it.first }.take(MAX_DAYS).toMap()

        return LearnProgress(
            cards = cards,
            days = days,
            xp = num(raw["xp"], 0.0, 100_000_000.0).toInt(),
            best = num(raw["best"], 0.0, 100_000.0).toInt(),
            quizBest = num(raw["quizBest"], 0.0, 1000.0).toInt(),
        )
    }

    fun toJson(p: LearnProgress): JsonObject = buildJsonObject {
        put("cards", JsonObject(p.cards.mapValues { (_, c) ->
            buildJsonObject {
                put("box", c.box); put("due", c.due); put("seen", c.seen)
                put("correct", c.correct); put("updatedAt", c.updatedAt)
            }
        }))
        put("days", JsonObject(p.days.mapValues { JsonPrimitive(it.value) }))
        put("xp", p.xp)
        put("best", p.best)
        put("quizBest", p.quizBest)
    }

    fun sanitize(p: LearnProgress): LearnProgress = sanitize(toJson(p))

    /** Joins two copies (phone and server). Same result either way round. */
    fun merge(a: LearnProgress, b: LearnProgress): LearnProgress {
        val cards = a.cards.toMutableMap()
        for ((key, card) in b.cards) {
            val mine = cards[key]
            if (mine == null) { cards[key] = card; continue }
            val takes = card.updatedAt > mine.updatedAt ||
                (card.updatedAt == mine.updatedAt && (card.seen > mine.seen || (card.seen == mine.seen && card.box > mine.box)))
            if (takes) cards[key] = card
        }
        val days = a.days.toMutableMap()
        for ((d, xp) in b.days) days[d] = max(days[d] ?: 0, xp)
        return sanitize(
            LearnProgress(cards, days, max(a.xp, b.xp), max(a.best, b.best), max(a.quizBest, b.quizBest))
        )
    }

    private fun shiftDay(d: String, by: Int): String {
        val cal = parseDay(d) ?: return d
        cal.add(Calendar.DAY_OF_MONTH, by)
        return format(cal)
    }

    /** Days practised in a row, ending today (or yesterday, until today ends). */
    fun streak(days: Map<String, Int>, today: String): Int {
        var cursor = if ((days[today] ?: 0) > 0) today else shiftDay(today, -1)
        var count = 0
        while ((days[cursor] ?: 0) > 0 && count < 10_000) {
            count++
            cursor = shiftDay(cursor, -1)
        }
        return count
    }

    /** Moves a flashcard after an answer (Leitner boxes). A miss comes back in 10 minutes. */
    fun review(card: LearnCard?, correct: Boolean, now: Long): LearnCard {
        val prev = card ?: LearnCard(0, 0, 0, 0, 0)
        val box = if (correct) min(MAX_BOX, prev.box + 1) else 0
        return LearnCard(
            box = box,
            due = if (correct) now + BOX_DAYS[box] * DAY else now + 10 * MINUTE,
            seen = prev.seen + 1,
            correct = prev.correct + if (correct) 1 else 0,
            updatedAt = now,
        )
    }

    /** The person's local calendar day, "yyyy-MM-dd". */
    fun localDay(millis: Long = nowMs()): String {
        val c = Calendar.getInstance().apply { timeInMillis = millis }
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
    }

    /** The last seven local days as millis, oldest first (for the streak dots). */
    fun lastWeek(millis: Long = nowMs()): List<Long> = (6 downTo 0).map { back ->
        Calendar.getInstance().apply { timeInMillis = millis; add(Calendar.DAY_OF_YEAR, -back) }.timeInMillis
    }
}
