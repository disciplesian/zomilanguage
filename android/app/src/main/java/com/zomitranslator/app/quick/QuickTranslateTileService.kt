package com.zomitranslator.app.quick

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.zomitranslator.app.data.UiStrings
import com.zomitranslator.app.data.tr

/** Quick Settings tile: one tap opens the quick translate panel over any app. */
class QuickTranslateTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        UiStrings.initialize(applicationContext)
        qsTile?.apply {
            state = Tile.STATE_INACTIVE
            label = tr("Zomi Translator").ifEmpty { "Zomi Translator" }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) subtitle = tr("Translate")
            updateTile()
        }
    }

    override fun onClick() {
        super.onClick()
        if (isLocked) unlockAndRun { openPanel() } else openPanel()
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun openPanel() {
        val intent = Intent(this, QuickTranslateActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        if (Build.VERSION.SDK_INT >= 34) {
            val pending = PendingIntent.getActivity(
                this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            startActivityAndCollapse(pending)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }
}
