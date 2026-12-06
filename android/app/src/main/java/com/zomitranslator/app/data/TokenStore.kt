package com.zomitranslator.app.data

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

/** Private app-storage for the portal session tokens. */
class TokenStore(context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("zomi_portal_session", Context.MODE_PRIVATE)

    init {
        // Sessions from the previous sign-in system are no longer valid.
        if (prefs.contains(LEGACY_ACCESS) || prefs.contains(LEGACY_REFRESH)) {
            prefs.edit().remove(LEGACY_ACCESS).remove(LEGACY_REFRESH).apply()
        }
    }

    /**
     * Stable per-device identifier for the anonymous translation free tier.
     * Guests get a daily allowance of free AI words;
     * the ID persists so the allowance is tracked across app restarts.
     */
    fun anonymousId(): String {
        prefs.getString(KEY_ANONYMOUS, null)?.let { return it }
        val generated = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_ANONYMOUS, generated).apply()
        return generated
    }

    var accessToken: String?
        get() = prefs.getString(KEY_ACCESS, null)
        set(value) = prefs.edit().apply {
            if (value == null) remove(KEY_ACCESS) else putString(KEY_ACCESS, value)
        }.apply()

    var refreshToken: String?
        get() = prefs.getString(KEY_REFRESH, null)
        set(value) = prefs.edit().apply {
            if (value == null) remove(KEY_REFRESH) else putString(KEY_REFRESH, value)
        }.apply()

    fun clear() {
        prefs.edit().remove(KEY_ACCESS).remove(KEY_REFRESH).apply()
    }

    private companion object {
        const val KEY_ACCESS = "sb_access_token"
        const val KEY_REFRESH = "sb_refresh_token"
        const val LEGACY_ACCESS = "access_token"
        const val LEGACY_REFRESH = "refresh_token"
        const val KEY_ANONYMOUS = "anonymous_id"
    }
}
