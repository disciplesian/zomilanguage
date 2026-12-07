package com.zomitranslator.app.widget

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zomitranslator.app.MainActivity
import com.zomitranslator.app.data.LearnWord
import com.zomitranslator.app.data.UiStrings
import com.zomitranslator.app.data.WordOfDay
import com.zomitranslator.app.data.tr

/** Home screen widget: today's Zomi word, the same word as on iPhone and the website.
 *  Tapping it opens the word in the translator. */
class WordOfDayWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(
        setOf(DpSize(110.dp, 110.dp), DpSize(250.dp, 110.dp)),
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        UiStrings.initialize(context)
        val word = WordOfDay.word(context)
        val title = tr("Word of the day")
        val empty = tr("Open Zomi Translator to load today's word.")
        provideContent { Content(context, word, title, empty) }
    }

    @Composable
    private fun Content(context: Context, word: LearnWord?, title: String, empty: String) {
        val wide = LocalSize.current.width >= 250.dp
        val open = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (word != null) {
                putExtra(MainActivity.EXTRA_TEXT, word.zomi)
                putExtra(MainActivity.EXTRA_ZOMI_TO_ENGLISH, true)
            }
        }
        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(ColorProvider(Canvas))
                .cornerRadius(24.dp)
                .padding(horizontal = 16.dp, vertical = 14.dp)
                .clickable(actionStartActivity(open)),
            verticalAlignment = Alignment.Vertical.CenterVertically,
        ) {
            Text(
                title,
                style = TextStyle(color = ColorProvider(Cyan), fontSize = 12.sp, fontWeight = FontWeight.Medium),
                maxLines = 1,
            )
            Spacer(GlanceModifier.height(6.dp))
            if (word == null) {
                Text(empty, style = TextStyle(color = ColorProvider(Muted), fontSize = 13.sp))
                return@Column
            }
            Text(
                word.zomi,
                style = TextStyle(color = ColorProvider(Color.White), fontSize = if (wide) 24.sp else 20.sp, fontWeight = FontWeight.Medium),
                maxLines = 2,
            )
            Spacer(GlanceModifier.height(4.dp))
            Text(
                word.english,
                style = TextStyle(color = ColorProvider(Muted), fontSize = 15.sp),
                maxLines = if (wide) 2 else 1,
            )
            word.pos?.takeIf { it.isNotBlank() && wide }?.let { pos ->
                Spacer(GlanceModifier.height(6.dp))
                Text(pos, style = TextStyle(color = ColorProvider(Mint), fontSize = 12.sp, fontWeight = FontWeight.Medium))
            }
        }
    }

    companion object {
        private val Canvas = Color(0xFF20243A)
        private val Cyan = Color(0xFF00F0FF)
        private val Mint = Color(0xFF4DE8C2)
        private val Muted = Color(0xB8FFFFFF)

        /** Refreshes every placed widget (e.g. when the app opens on a new day). */
        suspend fun refresh(context: Context) {
            runCatching { WordOfDayWidget().updateAll(context) }
        }
    }
}

class WordOfDayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = WordOfDayWidget()
}
