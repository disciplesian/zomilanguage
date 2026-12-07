package com.zomitranslator.app.data

import android.content.Context
import io.ktor.client.call.body
import io.ktor.client.plugins.ClientRequestException
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** A message staff post from the admin console, shown as a banner. */
@Serializable
data class Announcement(
    val id: String = "",
    val title: String = "",
    val body: String = "",
)

@Serializable
private data class AnnouncementsResponse(val announcements: List<Announcement> = emptyList())

@Serializable
private data class ReportBody(
    val sourceText: String,
    val translatedText: String,
    val sourceLang: String,
    val targetLang: String,
    val reason: String = "",
    val anonymousId: String,
)

/**
 * Announcements and "Suggest a better translation". Same server routes as the
 * other apps, so suggestions land in the one review queue.
 */
object CommunityApi {
    class SendException(message: String) : Exception(message)

    private const val PREFS = "community"
    private const val KEY_DISMISSED = "dismissed_announcements"

    /** Live announcements for Android. Never throws. */
    suspend fun announcements(): List<Announcement> = try {
        PortalHttp.client.get("${AppConfig.API_BASE_URL}/api/announcements?platform=android")
            .body<AnnouncementsResponse>()
            .announcements
            .filter { it.id.isNotBlank() && it.title.isNotBlank() }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        emptyList()
    }

    fun dismissed(context: Context): List<String> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_DISMISSED, null) ?: return emptyList()
        return runCatching { PortalHttp.json.decodeFromString(ListSerializer(String.serializer()), raw) }.getOrDefault(emptyList())
    }

    fun dismiss(context: Context, id: String) {
        val next = (dismissed(context) + id).distinct().takeLast(50)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_DISMISSED, PortalHttp.json.encodeToString(ListSerializer(String.serializer()), next))
            .apply()
    }

    /** "Better translation: X\nnote", the format the admin console reads. */
    fun composeReason(better: String, note: String): String =
        listOf(better.trim().takeIf { it.isNotEmpty() }?.let { "Better translation: $it" }, note.trim().takeIf { it.isNotEmpty() })
            .filterNotNull()
            .joinToString("\n")
            .take(500)

    suspend fun report(sourceText: String, translatedText: String, sourceLang: String, targetLang: String, reason: String) {
        val token = runCatching { AuthManager.accessToken() }.getOrNull()
        val anonymousId = AuthManager.anonymousId()
        try {
            PortalHttp.client.post("${AppConfig.API_BASE_URL}/api/reports") {
                contentType(ContentType.Application.Json)
                header("X-Anonymous-Id", anonymousId)
                if (!token.isNullOrBlank()) header(HttpHeaders.Authorization, "Bearer $token")
                setBody(
                    ReportBody(
                        sourceText = sourceText.take(2000),
                        translatedText = translatedText.take(2000),
                        sourceLang = sourceLang,
                        targetLang = targetLang,
                        reason = reason,
                        anonymousId = anonymousId,
                    )
                )
            }.bodyAsText()
        } catch (e: CancellationException) {
            throw e
        } catch (e: ClientRequestException) {
            val code = runCatching {
                PortalHttp.json.parseToJsonElement(e.response.bodyAsText()).jsonObject["error"]?.jsonPrimitive?.content
            }.getOrNull()
            throw SendException(
                when (code) {
                    "rate_limited" -> tr("You've sent a lot just now. Please try again in a few minutes.")
                    "blocked" -> tr("Sending isn't available on this device right now.")
                    else -> tr("Could not send. Please try again.")
                }
            )
        } catch (e: Exception) {
            throw SendException(tr("Could not send. Please try again."))
        }
    }
}
