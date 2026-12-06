package com.zomitranslator.app.data

/**
 * Public runtime configuration for the Zomi Translator Android app.
 * These are the same client-side public identifiers used by the iOS and web clients.
 */
object AppConfig {
    const val SUPABASE_URL = "https://qozfmfrbjlvmurghgbkb.supabase.co"
    const val SUPABASE_ANON_KEY = "sb_publishable_YDMklEgkWSd32wdhiaa1wQ_3ZACnjar"
    const val API_BASE_URL = "https://zomilanguage-backend.rork.app"
    const val SUPPORT_EMAIL = "support@zomitranslator.com"
    const val WEBSITE_URL = "https://zomilanguage.rork.app"

    const val CALLBACK_SCHEME = "zomitranslator"
    const val CALLBACK_HOST = "auth-callback"
    val callbackUrl: String get() = "$CALLBACK_SCHEME://$CALLBACK_HOST"
}
