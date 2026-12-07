package com.zomitranslator.app.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class LearnTopic(val id: String, val label: String, val color: String)

@Serializable
data class Phrase(val id: String, val english: String, val zomi: String? = null)

@Serializable
data class PhraseTopic(
    val id: String,
    val name: String,
    val blurb: String = "",
    val color: String = "#00F0FF",
    val phrases: List<Phrase> = emptyList(),
) {
    val verifiedCount: Int get() = phrases.count { !it.zomi.isNullOrBlank() }
}

@Serializable
private data class LearnPayload(val topics: List<LearnTopic> = emptyList(), val words: List<LearnWord> = emptyList())

@Serializable
private data class PhrasebookPayload(val topics: List<PhraseTopic> = emptyList())

enum class QuizDirection { TO_ENGLISH, TO_ZOMI }

data class QuizQuestion(
    val word: LearnWord,
    val direction: QuizDirection,
    val prompt: String,
    val options: List<String>,
    val answer: String,
)

/**
 * Learn word pool and topics from the bundled learn-words.json (every meaning
 * from the verified dictionary), and the starter phrasebook. Card and quiz
 * builders match the iPhone app and expo/lib/learnWords.ts.
 */
object LearnLibrary {
    private val json = Json { ignoreUnknownKeys = true }

    @Volatile private var payload: LearnPayload? = null
    @Volatile private var phrasebook: List<PhraseTopic>? = null

    private fun load(context: Context): LearnPayload {
        payload?.let { return it }
        val loaded = runCatching {
            val raw = context.applicationContext.assets.open("learn-words.json").bufferedReader().use { it.readText() }
            json.decodeFromString<LearnPayload>(raw)
        }.getOrDefault(LearnPayload())
        payload = loaded
        return loaded
    }

    fun topics(context: Context): List<LearnTopic> = load(context).topics
    fun pool(context: Context): List<LearnWord> = load(context).words
    fun words(context: Context, topic: String): List<LearnWord> = pool(context).filter { it.topic == topic }

    fun phraseTopics(context: Context): List<PhraseTopic> {
        phrasebook?.let { return it }
        val loaded = runCatching {
            val raw = context.applicationContext.assets.open("phrasebook.json").bufferedReader().use { it.readText() }
            json.decodeFromString<PhrasebookPayload>(raw).topics
        }.getOrDefault(emptyList())
        phrasebook = loaded
        return loaded
    }

    /** Cards due now (oldest first), then up to [newLimit] never-seen words. */
    fun cardSession(words: List<LearnWord>, cards: Map<String, LearnCard>, now: Long, newLimit: Int, size: Int = 15): List<LearnWord> {
        val due = words
            .filter { w -> cards[w.id]?.let { it.seen > 0 && it.due <= now } == true }
            .sortedBy { cards[it.id]?.due ?: 0 }
        val fresh = words.filter { (cards[it.id]?.seen ?: 0) == 0 }.take(newLimit.coerceAtLeast(0))
        return (due + fresh).take(size)
    }

    /** Cards to review now plus today's remaining new words (the "due" count). */
    fun dueCount(pool: List<LearnWord>, cards: Map<String, LearnCard>, now: Long): Int {
        var due = 0
        var fresh = 0
        for (w in pool) {
            val c = cards[w.id]
            if (c != null && c.seen > 0) {
                if (c.due <= now) due++
            } else fresh++
        }
        return due + minOf(fresh, LearnRules.NEW_CARDS_PER_DAY)
    }

    /** 10 questions, 4 options each, alternating directions, no duplicate options. */
    fun quiz(words: List<LearnWord>, others: List<LearnWord>, count: Int = 10): List<QuizQuestion> =
        words.shuffled().take(count).mapIndexed { i, word ->
            val direction = if (i % 2 == 0) QuizDirection.TO_ENGLISH else QuizDirection.TO_ZOMI
            fun side(w: LearnWord) = if (direction == QuizDirection.TO_ENGLISH) w.english else w.zomi
            val answer = side(word)
            val prompt = if (direction == QuizDirection.TO_ENGLISH) word.zomi else word.english
            val used = mutableSetOf(answer.lowercase())
            val same = others.filter { it.topic == word.topic && it.id != word.id }.shuffled()
            val rest = others.filter { it.topic != word.topic }.shuffled()
            val options = mutableListOf(answer)
            for (w in same + rest) {
                if (options.size >= 4) break
                val v = side(w)
                // A word sharing the prompt ("lungdam" is thank, happy and glad) would be a second right answer.
                val shared = if (direction == QuizDirection.TO_ENGLISH) w.zomi else w.english
                if (shared.equals(prompt, ignoreCase = true)) continue
                if (!used.add(v.lowercase())) continue
                options += v
            }
            QuizQuestion(word, direction, prompt, options.shuffled(), answer)
        }
}

/** "#RRGGBB" → ARGB long, falling back to the brand cyan. */
fun hexColor(hex: String): Long {
    val clean = hex.trim().removePrefix("#")
    val rgb = clean.toLongOrNull(16)?.takeIf { clean.length == 6 } ?: 0x00F0FF
    return 0xFF000000 or rgb
}
