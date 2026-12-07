package com.zomitranslator.app.data

import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The week's document allowance, as the backend reports it. */
data class DocumentAllowance(
    val limit: Int = 3,
    val used: Int = 0,
    val remaining: Int = 3,
    val maxWords: Int = 7000,
    /** When the weekly count resets (ISO 8601), for the label at the top. */
    val resetAt: String? = null,
)

/** One section of a document: a piece of the original and its translation. */
data class DocumentSection(
    val index: Int,
    val text: String,
    var translation: String? = null,
    var source: ResultSource? = null,
    var wordsVerified: Int? = null,
    var wordsTotal: Int? = null,
)

/** A row in the documents library. */
data class DocumentSummary(
    val id: String,
    var title: String = "",
    val sourceLang: String = "zomi",
    val targetLang: String = "english",
    var status: String = "created",
    val sectionCount: Int = 0,
    var sectionsDone: Int = 0,
    val wordCount: Int = 0,
    var wordsTotal: Int = 0,
    var wordsVerified: Int = 0,
    val createdAt: String? = null,
    val updatedAt: String? = null,
)

/** The offer the server makes for a document longer than the word limit:
 *  parts that each fit, cut at paragraph breaks. */
data class DocumentPartOffer(
    val index: Int,
    val start: Int,
    val end: Int,
    val words: Int,
    val preview: String,
)

/** A document with its sections, as the detail endpoint returns it. */
data class DocumentRecord(
    val summary: DocumentSummary,
    val sections: List<DocumentSection>,
)

/** A finished section translation, as /documents/:id/translate answers. */
data class SectionResult(
    val index: Int,
    val translation: String,
    val source: ResultSource?,
    val wordsTotal: Int?,
    val wordsVerified: Int?,
    val sectionsDone: Int?,
    val sectionCount: Int?,
)

/** One line read from a photo by /media/read-photo. */
data class PhotoLines(val text: String, val lines: List<String>)

/** Raised when a document or photo request fails; [code] matches the server's. */
class DocumentsException(
    val code: String,
    val detail: String? = null,
    /** "too_long": the word counts and the parts the server offered. */
    val words: Int? = null,
    val maxWords: Int? = null,
    val parts: List<DocumentPartOffer> = emptyList(),
    val allowance: DocumentAllowance? = null,
) : Exception(detail ?: code)

/** Client for the shared backend's document endpoints. Signed-in only. */
object DocumentsApi {

    private val parser = Json { ignoreUnknownKeys = true; isLenient = true }

    @Serializable
    private data class CreateBody(
        val title: String,
        val text: String,
        val sourceLanguage: String,
        val targetLanguage: String,
    )

    @Serializable
    private data class ExtractBody(val mimeType: String, val data: String)

    @Serializable
    private data class ReadPhotoBody(val mimeType: String, val data: String, val anonymousId: String)

    @Serializable
    private data class RenameBody(val title: String)

    @Serializable
    private data class TranslateBody(val index: Int? = null)

    // MARK: - Requests

    /**
     * One JSON request against the backend. Never throws for a 4xx/5xx — the
     * caller checks [HttpResult.status] — so error codes can be mapped to
     * friendly messages (and a parts offer to its fields).
     */
    private suspend fun request(
        token: String?,
        method: String,
        path: String,
        body: Any? = null,
    ): HttpResult {
        val url = "${AppConfig.API_BASE_URL}/api$path"
        val response = when (method) {
            "GET" -> PortalHttp.client.get(url) {
                token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
            }
            "POST" -> PortalHttp.client.post(url) {
                token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
                contentType(ContentType.Application.Json)
                body?.let { setBody(it) }
            }
            "PATCH" -> PortalHttp.client.patch(url) {
                token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
                contentType(ContentType.Application.Json)
                body?.let { setBody(it) }
            }
            "DELETE" -> PortalHttp.client.delete(url) {
                token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
            }
            else -> throw IllegalArgumentException(method)
        }
        return HttpResult(response.status.value, response.bodyAsText())
    }

    private class HttpResult(val status: Int, val text: String) {
        val json: JsonObject? = runCatching { parser.parseToJsonElement(text).jsonObject }.getOrNull()

        fun string(key: String): String? = (json?.get(key) as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
        fun int(key: String): Int? = (json?.get(key) as? kotlinx.serialization.json.JsonPrimitive)?.intOrNull

        /** Throws [DocumentsException] with the server's error code and fields. */
        fun errorOrThrow(): Nothing {
            throw DocumentsException(
                code = string("error") ?: "HTTP $status",
                detail = string("message"),
                words = int("words"),
                maxWords = int("maxWords"),
                parts = parts(json?.get("parts")),
                allowance = allowance(json?.get("allowance")),
            )
        }
    }

    // MARK: - Parsing

    private fun allowance(raw: Any?): DocumentAllowance? {
        val json = (raw as? JsonObject) ?: return null
        val prim = { key: String -> (json[key] as? kotlinx.serialization.json.JsonPrimitive)?.intOrNull }
        return DocumentAllowance(
            limit = prim("limit") ?: 3,
            used = prim("used") ?: 0,
            remaining = prim("remaining") ?: 3,
            maxWords = prim("maxWords")?.takeIf { it > 0 } ?: 7000,
            resetAt = (json["resetAt"] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull,
        )
    }

    private fun summary(json: JsonObject): DocumentSummary {
        val prim = { key: String -> (json[key] as? kotlinx.serialization.json.JsonPrimitive) }
        val int = { key: String -> prim(key)?.intOrNull ?: 0 }
        val str = { key: String -> prim(key)?.contentOrNull }
        return DocumentSummary(
            id = str("id") ?: "",
            title = str("title") ?: "",
            sourceLang = str("source_lang") ?: "zomi",
            targetLang = str("target_lang") ?: "english",
            status = str("status") ?: "created",
            sectionCount = int("section_count"),
            sectionsDone = int("sections_done"),
            wordCount = int("word_count"),
            wordsTotal = int("words_total"),
            wordsVerified = int("words_verified"),
            createdAt = str("created_at"),
            updatedAt = str("updated_at"),
        )
    }

    private fun sections(raw: Any?): List<DocumentSection> {
        val list = (raw as? kotlinx.serialization.json.JsonArray) ?: return emptyList()
        return list.mapIndexed { index, item ->
            val json = item.jsonObject
            val prim = { key: String -> (json[key] as? kotlinx.serialization.json.JsonPrimitive) }
            DocumentSection(
                index = index,
                text = prim("text")?.contentOrNull ?: "",
                translation = prim("translation")?.contentOrNull,
                source = ResultSource.from(prim("kind")?.contentOrNull, ""),
                wordsVerified = prim("words_verified")?.intOrNull ?: prim("wordsVerified")?.intOrNull,
                wordsTotal = prim("words_total")?.intOrNull ?: prim("wordsTotal")?.intOrNull,
            )
        }
    }

    private fun parts(raw: Any?): List<DocumentPartOffer> {
        val list = (raw as? kotlinx.serialization.json.JsonArray) ?: return emptyList()
        return list.mapNotNull { item ->
            val json = item.jsonObject
            val prim = { key: String -> (json[key] as? kotlinx.serialization.json.JsonPrimitive)?.intOrNull }
            DocumentPartOffer(
                index = prim("index") ?: return@mapNotNull null,
                start = prim("start") ?: return@mapNotNull null,
                end = prim("end") ?: return@mapNotNull null,
                words = prim("words") ?: 0,
                preview = (json["preview"] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull ?: "",
            )
        }
    }

    // MARK: - Endpoints

    /** The library plus this week's allowance. */
    suspend fun list(token: String): Pair<List<DocumentSummary>, DocumentAllowance?> {
        val result = request(token, "GET", "/documents")
        if (result.status != 200) result.errorOrThrow()
        val root = result.json ?: return emptyList<DocumentSummary>() to null
        val documents = ((root["documents"] as? kotlinx.serialization.json.JsonArray) ?: kotlinx.serialization.json.JsonArray(emptyList()))
            .mapNotNull { (it as? JsonObject)?.takeIf { o -> o.jsonObject["id"] != null }?.let(::summary) }
        return documents to allowance(root["allowance"])
    }

    /** One document with its sections. */
    suspend fun get(token: String, id: String): DocumentRecord {
        val result = request(token, "GET", "/documents/$id")
        if (result.status != 200) result.errorOrThrow()
        val document = result.json?.get("document") as? JsonObject
            ?: throw DocumentsException("not_found")
        return DocumentRecord(summary(document), sections(document["sections"]))
    }

    /** This week's allowance alone. */
    suspend fun allowance(token: String): DocumentAllowance {
        val result = request(token, "GET", "/documents/allowance")
        if (result.status != 200) result.errorOrThrow()
        return allowance(result.json?.get("allowance")) ?: throw DocumentsException("documents_failed")
    }

    /** Reads a PDF or a photo into text for the preview. Uses none of the week's documents. */
    suspend fun extract(token: String, mimeType: String, base64: String): String {
        val result = request(token, "POST", "/documents/extract", ExtractBody(mimeType, base64))
        if (result.status != 200) result.errorOrThrow()
        return result.string("text")?.takeIf { it.isNotEmpty() }
            ?: throw DocumentsException(result.string("error") ?: "no_text", result.string("message"))
    }

    /** Creates a document. Throws with `parts` filled when the text is longer
     *  than the limit — each part can then be created as its own document. */
    suspend fun create(
        token: String,
        title: String,
        text: String,
        source: String,
        target: String,
    ): Pair<String, DocumentAllowance?> {
        val result = request(token, "POST", "/documents", CreateBody(title, text, source, target))
        if (result.status != 200) result.errorOrThrow()
        val id = result.string("id") ?: throw DocumentsException("documents_failed", allowance = allowance(result.json?.get("allowance")))
        return id to allowance(result.json?.get("allowance"))
    }

    /** Translates one section (default: the next one not yet done). */
    suspend fun translateSection(token: String, id: String, index: Int? = null): SectionResult {
        val result = request(token, "POST", "/documents/$id/translate", TranslateBody(index))
        if (result.status != 200) result.errorOrThrow()
        val idx = result.int("index") ?: throw DocumentsException("already_done")
        val translation = result.string("translation") ?: throw DocumentsException("already_done")
        return SectionResult(
            index = idx,
            translation = translation,
            source = ResultSource.from(result.string("kind"), ""),
            wordsTotal = result.int("wordsTotal"),
            wordsVerified = result.int("wordsVerified"),
            sectionsDone = result.int("sectionsDone"),
            sectionCount = result.int("sectionCount"),
        )
    }

    suspend fun rename(token: String, id: String, title: String) {
        val result = request(token, "PATCH", "/documents/$id", RenameBody(title))
        if (result.status != 200) result.errorOrThrow()
    }

    suspend fun delete(token: String, id: String) {
        val result = request(token, "DELETE", "/documents/$id")
        if (result.status != 200) result.errorOrThrow()
    }

    /** Reads a photo into text and lines for camera translate. Open to guests (rate limited). */
    suspend fun readPhoto(token: String?, anonymousId: String, mimeType: String, base64: String): PhotoLines {
        val result = request(token, "POST", "/media/read-photo", ReadPhotoBody(mimeType, base64, anonymousId))
        if (result.status != 200) result.errorOrThrow()
        val text = result.string("text").orEmpty()
        val lines = ((result.json?.get("lines") as? kotlinx.serialization.json.JsonArray) ?: kotlinx.serialization.json.JsonArray(emptyList()))
            .mapNotNull { (it as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull }
        if (lines.isEmpty()) throw DocumentsException("no_text")
        return PhotoLines(text, lines)
    }
}
