package com.zomitranslator.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.lifecycleScope
import com.zomitranslator.app.data.AppConfig
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.HistoryRepository
import com.zomitranslator.app.data.HistorySync
import com.zomitranslator.app.data.LearnStore
import com.zomitranslator.app.data.ProblemReporter
import com.zomitranslator.app.data.TranslateHandoff
import com.zomitranslator.app.data.TranslateInbox
import com.zomitranslator.app.data.TranslatePrefs
import com.zomitranslator.app.data.UiStrings
import com.zomitranslator.app.ui.components.FestiveSplash
import com.zomitranslator.app.ui.navigation.AppNavigation
import com.zomitranslator.app.ui.theme.AppTheme
import com.zomitranslator.app.ui.theme.ThemeStore
import com.zomitranslator.app.widget.WordOfDayWidget
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    /** Tab requested by a home-screen shortcut (translate / dictionary). */
    private val requestedRoute = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        ProblemReporter.install(applicationContext)
        lifecycleScope.launch(Dispatchers.IO) { ProblemReporter.sendPending(applicationContext) }
        UiStrings.initialize(applicationContext)
        ThemeStore.initialize(applicationContext)
        TranslatePrefs.initialize(applicationContext)
        AuthManager.initialize(applicationContext)
        HistoryRepository.initialize(applicationContext)
        HistorySync.start()
        LearnStore.initialize(applicationContext)
        lifecycleScope.launch { AuthManager.restoreSession() }
        // Build the dictionary search index off the main thread so the first
        // keystroke on Translate or Dictionary is instant.
        lifecycleScope.launch(Dispatchers.Default) { DictionaryRepository.warmUp(applicationContext) }

        handleIntent(intent)

        setContent {
            AppTheme {
                // Festive opening screen during the Christmas season, over the app.
                var showSplash by remember {
                    mutableStateOf(
                        ThemeStore.isChristmasSeason &&
                            ThemeStore.showsFestiveSplash &&
                            ThemeStore.decorations.showsLights
                    )
                }
                Box(Modifier.fillMaxSize()) {
                    AppNavigation(initialRoute = requestedRoute.value)
                    if (showSplash) FestiveSplash { showSplash = false }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private var receivedCallback = false

    override fun onResume() {
        super.onResume()
        AuthManager.onAppResumed(hasCallback = receivedCallback)
        HistorySync.onAppResumed()
        LearnStore.refreshDay()
        receivedCallback = false
        // Keeps the home screen word current (it changes at local midnight).
        lifecycleScope.launch { runCatching { WordOfDayWidget.refresh(applicationContext) } }
    }

    private fun handleIntent(intent: Intent?) {
        intent?.getStringExtra(EXTRA_ROUTE)?.let { requestedRoute.value = it }
        intent?.getStringExtra(EXTRA_TEXT)?.takeIf { it.isNotBlank() }?.let { text ->
            val direction = if (intent.hasExtra(EXTRA_ZOMI_TO_ENGLISH)) intent.getBooleanExtra(EXTRA_ZOMI_TO_ENGLISH, true) else null
            intent.removeExtra(EXTRA_TEXT)
            TranslateInbox.send(TranslateHandoff(text, direction))
        }
        val data = intent?.data ?: return
        if (data.scheme != AppConfig.CALLBACK_SCHEME || data.host != AppConfig.CALLBACK_HOST) return
        receivedCallback = true
        intent.data = null
        lifecycleScope.launch { AuthManager.handleCallback(data) }
    }

    companion object {
        const val EXTRA_ROUTE = "route"
        /** Text to translate, handed over from the quick panel. */
        const val EXTRA_TEXT = "translate_text"
        const val EXTRA_ZOMI_TO_ENGLISH = "zomi_to_english"
    }
}
