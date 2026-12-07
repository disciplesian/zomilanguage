package com.zomitranslator.app.data

import io.ktor.client.call.body
import io.ktor.client.plugins.ClientRequestException
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Topics offered by the contact form. Ids match the server. */
enum class ContactTopic(val id: String, val label: String) {
    TranslationFix("translation_fix", "Translation fix"),
    Question("question", "Question"),
    Bug("bug", "Bug"),
    Partnership("partnership", "Church or school partnership"),
    Other("other", "Other"),
}

@Serializable
private data class ContactBody(
    val topic: String,
    val message: String,
    val name: String,
    val email: String,
    val anonymousId: String,
    val appVersion: String,
    val deviceInfo: String,
    val sourceText: String = "",
    val translatedText: String = "",
    /** Spam trap: people never fill it. */
    val website: String = "",
)

@Serializable
private data class ContactResponse(val ok: Boolean = false)

/** Sends the built-in contact form. Messages are saved first, then emailed to support. */
object ContactApi {
    class ContactException(message: String) : Exception(message)

    suspend fun send(
        topic: ContactTopic,
        message: String,
        name: String,
        email: String,
        appVersion: String,
        deviceInfo: String,
        sourceText: String = "",
        translatedText: String = "",
    ) {
        val token = runCatching { AuthManager.accessToken() }.getOrNull()
        val anonymousId = AuthManager.anonymousId()
        try {
            PortalHttp.client.post("${AppConfig.API_BASE_URL}/api/contact") {
                contentType(ContentType.Application.Json)
                header("X-Anonymous-Id", anonymousId)
                if (!token.isNullOrBlank()) header(HttpHeaders.Authorization, "Bearer $token")
                setBody(
                    ContactBody(
                        topic = topic.id,
                        message = message,
                        name = name,
                        email = email,
                        anonymousId = anonymousId,
                        appVersion = appVersion,
                        deviceInfo = deviceInfo,
                        sourceText = sourceText,
                        translatedText = translatedText,
                    )
                )
            }.body<ContactResponse>()
        } catch (e: CancellationException) {
            throw e
        } catch (e: ClientRequestException) {
            val code = runCatching {
                PortalHttp.json.parseToJsonElement(e.response.bodyAsText()).jsonObject["error"]?.jsonPrimitive?.content
            }.getOrNull()
            throw ContactException(messageFor(code))
        } catch (e: Exception) {
            throw ContactException("Couldn't send your message. Check your connection and try again.")
        }
    }

    private fun messageFor(code: String?): String = when (code) {
        "missing_value" -> "Please write a little more in your message."
        "invalid_email" -> "Please enter a valid email address so we can reply."
        "too_many_links" -> "Please include no more than two links."
        "duplicate" -> "You already sent this message. We'll reply soon."
        "rate_limited" -> "You've sent several messages in a short time. Please try again in an hour."
        "blocked" -> "Messages can't be sent from this device right now."
        else -> "Couldn't send your message. Please try again."
    }
}
