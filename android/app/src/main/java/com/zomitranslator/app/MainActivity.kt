package com.zomitranslator.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.lifecycleScope
import com.zomitranslator.app.data.AppConfig
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.DictionaryRepository
import com.zomitranslator.app.data.HistoryRepository
import com.zomitranslator.app.data.HistorySync
import com.zomitranslator.app.data.ProblemReporter
import com.zomitranslator.app.data.UiStrings
import com.zomitranslator.app.ui.navigation.AppNavigation
import com.zomitranslator.app.ui.theme.AppTheme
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
        AuthManager.initialize(applicationContext)
        HistoryRepository.initialize(applicationContext)
        HistorySync.start()
        lifecycleScope.launch { AuthManager.restoreSession() }
        // Build the dictionary search index off the main thread so the first
        // keystroke on Translate or Dictionary is instant.
        lifecycleScope.launch(Dispatchers.Default) { DictionaryRepository.warmUp(applicationContext) }

        handleIntent(intent)

        setContent {
            AppTheme {
                AppNavigation(initialRoute = requestedRoute.value)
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
        receivedCallback = false
    }

    private fun handleIntent(intent: Intent?) {
        intent?.getStringExtra(EXTRA_ROUTE)?.let { requestedRoute.value = it }
        val data = intent?.data ?: return
        if (data.scheme != AppConfig.CALLBACK_SCHEME || data.host != AppConfig.CALLBACK_HOST) return
        receivedCallback = true
        intent.data = null
        lifecycleScope.launch { AuthManager.handleCallback(data) }
    }

    companion object {
        const val EXTRA_ROUTE = "route"
    }
}
