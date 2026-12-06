package com.zomitranslator.app.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import io.ktor.client.call.body
import io.ktor.client.plugins.ClientRequestException
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom

@Serializable
data class AuthUser(
    val id: String,
    val email: String,
    val name: String? = null,
    val picture: String? = null,
)

/** Flip to true once the Apple web sign-in key is added in Supabase. */
private const val APPLE_WEB_READY = false

/** Sign-in providers offered in the app, in display order. */
enum class AuthProvider(val id: String, val label: String) {
    GOOGLE("google", "Google"),
    APPLE("apple", "Apple"),
    FACEBOOK("facebook", "Facebook"),
}

@Serializable
private data class PkceTokenRequest(
    @SerialName("auth_code") val authCode: String,
    @SerialName("code_verifier") val codeVerifier: String,
)

@Serializable
private data class RefreshRequest(@SerialName("refresh_token") val refreshToken: String)

@Serializable
private data class TokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String = "",
)

/**
 * Google / Apple / Facebook sign-in with the app's own account system (PKCE).
 * The provider page opens in the browser and returns to
 * `zomitranslator://auth-callback`, where the code is exchanged for a session.
 */
object AuthManager {

    private lateinit var tokenStore: TokenStore
    private val json = Json { ignoreUnknownKeys = true }
    private var codeVerifier: String? = null

    private val _user = MutableStateFlow<AuthUser?>(null)
    val user: StateFlow<AuthUser?> = _user.asStateFlow()

    private val _isLoading = MutableStateFlow(true)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    private val _isSigningIn = MutableStateFlow(false)
    val isSigningIn: StateFlow<Boolean> = _isSigningIn.asStateFlow()

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error.asStateFlow()

    /** Providers switched on for this app; empty until loaded. */
    private val _providers = MutableStateFlow<List<AuthProvider>>(emptyList())
    val providers: StateFlow<List<AuthProvider>> = _providers.asStateFlow()

    private val _providersLoaded = MutableStateFlow(false)
    val providersLoaded: StateFlow<Boolean> = _providersLoaded.asStateFlow()

    fun initialize(context: Context) {
        if (::tokenStore.isInitialized) return
        tokenStore = TokenStore(context.applicationContext)
    }

    /** Restores an existing session on app start and loads the providers. */
    suspend fun restoreSession() {
        try {
            val token = tokenStore.accessToken
            if (token == null) {
                if (tokenStore.refreshToken != null) refreshSession()
            } else {
                val decoded = userFromToken(token)
                if (decoded != null) _user.value = decoded else refreshSession()
            }
        } finally {
            _isLoading.value = false
        }
        loadProviders()
    }

    /** Reads which providers are switched on, so unconfigured ones stay hidden. */
    suspend fun loadProviders() {
        try {
            val settings: JsonObject = PortalHttp.client.get("${AppConfig.SUPABASE_URL}/auth/v1/settings") {
                header("apikey", AppConfig.SUPABASE_ANON_KEY)
            }.body()
            val external = settings["external"]?.jsonObject
            _providers.value = AuthProvider.entries.filter { provider ->
                // Apple in the browser needs the web sign-in key; hidden until it is added.
                (provider != AuthProvider.APPLE || APPLE_WEB_READY) &&
                    (external?.get(provider.id) as? JsonPrimitive)?.booleanOrNull == true
            }
        } catch (_: Exception) {
            // Keep the previous list; the panel shows the "being set up" note.
        } finally {
            _providersLoaded.value = true
        }
    }

    fun clearError() {
        _error.value = null
    }

    /** Opens the provider's sign-in page in the browser. */
    fun signIn(context: Context, provider: AuthProvider) {
        _isSigningIn.value = true
        _error.value = null
        try {
            val verifier = randomString(64)
            codeVerifier = verifier
            val builder = Uri.parse("${AppConfig.SUPABASE_URL}/auth/v1/authorize").buildUpon()
                .appendQueryParameter("provider", provider.id)
                .appendQueryParameter("redirect_to", AppConfig.callbackUrl)
                .appendQueryParameter("code_challenge", codeChallenge(verifier))
                .appendQueryParameter("code_challenge_method", "s256")
            if (provider == AuthProvider.FACEBOOK) builder.appendQueryParameter("scopes", "email public_profile")
            val intent = Intent(Intent.ACTION_VIEW, builder.build()).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (e: Exception) {
            codeVerifier = null
            _error.value = "Couldn't open the sign-in page. Please try again."
            _isSigningIn.value = false
        }
    }

    /**
     * Called when the app comes back to the foreground. If the user backed out of
     * the browser, stop the spinner; a late callback still finishes sign-in.
     */
    fun onAppResumed(hasCallback: Boolean) {
        if (!hasCallback && _isSigningIn.value) _isSigningIn.value = false
    }

    /** Handles the `zomitranslator://auth-callback?code=…` redirect. */
    suspend fun handleCallback(uri: Uri) {
        val fragment = uri.fragment?.let { Uri.parse("x:?$it") }
        val errorCode = uri.getQueryParameter("error") ?: fragment?.getQueryParameter("error")
        val errorDescription = uri.getQueryParameter("error_description")
            ?: fragment?.getQueryParameter("error_description")
        val code = uri.getQueryParameter("code")
        val verifier = codeVerifier
        codeVerifier = null

        if (errorCode != null || errorDescription != null) {
            _error.value = friendlyError(errorCode, errorDescription)
            _isSigningIn.value = false
            return
        }
        if (code == null || verifier == null) {
            _isSigningIn.value = false
            if (code != null) _error.value = "Sign-in expired. Please try again."
            return
        }
        try {
            val response: TokenResponse = PortalHttp.client.post("${AppConfig.SUPABASE_URL}/auth/v1/token?grant_type=pkce") {
                header("apikey", AppConfig.SUPABASE_ANON_KEY)
                contentType(ContentType.Application.Json)
                setBody(PkceTokenRequest(code, verifier))
            }.body()
            saveSession(response)
        } catch (e: IOException) {
            _error.value = "No connection. Check your internet and try again."
        } catch (e: Exception) {
            _error.value = "Sign-in didn't finish. Please try again."
        } finally {
            _isSigningIn.value = false
        }
    }

    fun signOut() {
        val token = tokenStore.accessToken
        tokenStore.clear()
        _user.value = null
        if (token != null) {
            // Best effort: end the session on the server too.
            CoroutineScope(Dispatchers.IO).launch {
                runCatching {
                    PortalHttp.client.post("${AppConfig.SUPABASE_URL}/auth/v1/logout?scope=local") {
                        header("apikey", AppConfig.SUPABASE_ANON_KEY)
                        header("Authorization", "Bearer $token")
                    }
                }
            }
        }
    }

    /** Valid access token for API calls, refreshing it when it is about to expire. */
    suspend fun accessToken(): String? {
        val token = tokenStore.accessToken
        if (token != null && userFromToken(token, leewaySeconds = 60) != null) return token
        refreshSession()
        return tokenStore.accessToken
    }

    /** Stable per-device ID for the guest daily free allowance. */
    fun anonymousId(): String = tokenStore.anonymousId()

    /**
     * Permanently deletes the signed-in account on the server, then signs out.
     * Returns true on success (Google Play in-app account deletion requirement).
     */
    suspend fun deleteAccount(): Boolean {
        val token = accessToken() ?: return false
        return try {
            PortalApi.deleteAccount(token)
            tokenStore.clear()
            _user.value = null
            true
        } catch (e: Exception) {
            false
        }
    }

    fun hasStoredSession(): Boolean =
        tokenStore.accessToken != null || tokenStore.refreshToken != null

    private fun saveSession(response: TokenResponse) {
        tokenStore.accessToken = response.accessToken
        if (response.refreshToken.isNotEmpty()) tokenStore.refreshToken = response.refreshToken
        _user.value = userFromToken(response.accessToken)
    }

    private suspend fun refreshSession() {
        val stored = tokenStore.refreshToken
        if (stored == null) {
            tokenStore.clear()
            _user.value = null
            return
        }
        try {
            val response: TokenResponse = PortalHttp.client.post("${AppConfig.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token") {
                header("apikey", AppConfig.SUPABASE_ANON_KEY)
                contentType(ContentType.Application.Json)
                setBody(RefreshRequest(stored))
            }.body()
            saveSession(response)
        } catch (e: ClientRequestException) {
            // The session was revoked or expired: sign out.
            tokenStore.clear()
            _user.value = null
        } catch (_: Exception) {
            // Offline or server hiccup: keep the session and try again later.
        }
    }

    private fun friendlyError(code: String?, description: String?): String {
        val text = (description ?: code ?: "").lowercase()
        return when {
            code == "access_denied" || "cancel" in text || "denied" in text -> "Sign-in was cancelled."
            "email" in text -> "Your account didn't share an email address. Please allow email access and try again."
            "not enabled" in text || "unsupported provider" in text -> "This sign-in option isn't available yet."
            else -> "Sign-in didn't finish. Please try again."
        }
    }

    /** Decodes the JWT payload for user info, returning null when expired. */
    private fun userFromToken(token: String, leewaySeconds: Long = 0): AuthUser? = try {
        val parts = token.split(".")
        if (parts.size != 3) null else {
            val payload = String(Base64.decode(parts[1], Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            val obj = json.parseToJsonElement(payload).jsonObject
            val sub = obj["sub"]?.jsonPrimitive?.content
            val exp = obj["exp"]?.jsonPrimitive?.content?.toLongOrNull()
            val meta = obj["user_metadata"] as? JsonObject
            fun metaString(key: String) = (meta?.get(key) as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() }
            when {
                sub == null -> null
                exp != null && (exp - leewaySeconds) * 1000L < System.currentTimeMillis() -> null
                else -> AuthUser(
                    id = sub,
                    email = (obj["email"] as? JsonPrimitive)?.content ?: metaString("email") ?: "",
                    name = metaString("full_name") ?: metaString("name"),
                    picture = metaString("avatar_url") ?: metaString("picture"),
                )
            }
        }
    } catch (_: Exception) {
        null
    }

    private fun randomString(length: Int): String {
        val chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
        val random = SecureRandom()
        return (1..length).map { chars[random.nextInt(chars.length)] }.joinToString("")
    }

    private fun codeChallenge(verifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray())
        return Base64.encodeToString(digest, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }
}

