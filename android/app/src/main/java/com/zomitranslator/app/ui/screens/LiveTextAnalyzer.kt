package com.zomitranslator.app.ui.screens

import android.graphics.RectF
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/** One line of text found in the live camera frame. [rect] is normalized to the upright frame. */
data class LiveTextLine(val id: String, val text: String, val rect: RectF)

/**
 * Reads text from camera frames on the phone, about twice a second, so the
 * viewfinder can highlight it before any photo is taken. Nothing is uploaded:
 * only a line the person taps is sent for translation.
 * [onLines] runs on the main thread with the lines and the upright frame size.
 */
class LiveTextAnalyzer(
    private val onLines: (List<LiveTextLine>, Int, Int) -> Unit,
) : ImageAnalysis.Analyzer {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    @Volatile
    var enabled: Boolean = false

    private var lastRun = 0L

    @OptIn(ExperimentalGetImage::class)
    override fun analyze(image: ImageProxy) {
        val media = image.image
        val now = SystemClock.elapsedRealtime()
        if (!enabled || media == null || now - lastRun < 450) {
            image.close()
            return
        }
        lastRun = now
        val rotation = image.imageInfo.rotationDegrees
        val upright = rotation == 90 || rotation == 270
        val width = if (upright) image.height else image.width
        val height = if (upright) image.width else image.height
        recognizer.process(InputImage.fromMediaImage(media, rotation))
            .addOnSuccessListener { result ->
                val repeats = mutableMapOf<String, Int>()
                val lines = result.textBlocks.asSequence()
                    .flatMap { it.lines.asSequence() }
                    .take(30)
                    .mapNotNull { line ->
                        val box = line.boundingBox ?: return@mapNotNull null
                        val text = line.text.trim()
                        if (text.length < 2 || text.none { it.isLetter() }) return@mapNotNull null
                        val index = repeats.getOrDefault(text, 0)
                        repeats[text] = index + 1
                        LiveTextLine(
                            id = "$text#$index",
                            text = text,
                            rect = RectF(
                                box.left / width.toFloat(),
                                box.top / height.toFloat(),
                                box.right / width.toFloat(),
                                box.bottom / height.toFloat(),
                            ),
                        )
                    }
                    .toList()
                if (enabled) onLines(lines, width, height)
            }
            .addOnCompleteListener { image.close() }
    }

    fun close() {
        enabled = false
        recognizer.close()
    }
}
