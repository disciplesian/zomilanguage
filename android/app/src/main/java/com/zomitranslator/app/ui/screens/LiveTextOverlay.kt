package com.zomitranslator.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.ResultSource
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.SourceBadge
import com.zomitranslator.app.ui.theme.PortalColors
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Highlights each line of text found in the live frame. The preview fills its
 * box (FILL_CENTER), so frame coordinates are mapped with the same aspect-fill math.
 */
@Composable
internal fun LiveTextHighlights(
    lines: List<LiveTextLine>,
    frameWidth: Int,
    frameHeight: Int,
    selectedText: String?,
    onTap: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        if (frameWidth <= 0 || frameHeight <= 0) return@BoxWithConstraints
        val viewW = constraints.maxWidth.toFloat()
        val viewH = constraints.maxHeight.toFloat()
        val scale = max(viewW / frameWidth, viewH / frameHeight)
        val shownW = frameWidth * scale
        val shownH = frameHeight * scale
        val offsetX = (viewW - shownW) / 2f
        val offsetY = (viewH - shownH) / 2f
        val pad = with(density) { 4.dp.toPx() }
        lines.forEach { line ->
            key(line.id) {
                val left = offsetX + line.rect.left * shownW - pad
                val top = offsetY + line.rect.top * shownH - pad
                val width = line.rect.width() * shownW + pad * 2
                val height = max(line.rect.height() * shownH + pad * 2, with(density) { 28.dp.toPx() })
                val selected = line.text == selectedText
                Box(
                    modifier = Modifier
                        .offset { IntOffset(left.roundToInt(), top.roundToInt()) }
                        .size(with(density) { width.toDp() }, with(density) { height.toDp() })
                        .background(PortalColors.ImmersiveMint.copy(alpha = if (selected) 0.32f else 0.14f), RoundedCornerShape(6.dp))
                        .border(
                            if (selected) 2.dp else 1.dp,
                            PortalColors.ImmersiveMint.copy(alpha = if (selected) 1f else 0.75f),
                            RoundedCornerShape(6.dp),
                        )
                        .clickable(role = Role.Button) { onTap(line.text) }
                        .semantics { contentDescription = line.text },
                )
            }
        }
    }
}

/** The hint at the top of the viewfinder and the card for the tapped line. */
@Composable
internal fun LiveTextChrome(
    hasLines: Boolean,
    source: String?,
    translation: String?,
    sourceKind: ResultSource?,
    copied: Boolean,
    onCopy: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxSize().padding(16.dp)) {
        if (source == null) {
            Text(
                tr(if (hasLines) "Point at text, then tap a highlighted line to translate it." else "Live text"),
                color = Color.White,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .background(Color.Black.copy(alpha = 0.55f), RoundedCornerShape(50))
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
            return@Box
        }
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(PortalColors.ImmersiveCanvas.copy(alpha = 0.94f), RoundedCornerShape(18.dp))
                .border(1.dp, PortalColors.ImmersiveMint.copy(alpha = 0.5f), RoundedCornerShape(18.dp))
                .padding(start = 16.dp, top = 12.dp, bottom = 12.dp, end = 6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    source,
                    color = Color.White.copy(alpha = 0.6f),
                    fontSize = 13.sp,
                    maxLines = 2,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = onClose, modifier = Modifier.size(44.dp)) {
                    Icon(Icons.Filled.Close, contentDescription = tr("Close"), tint = Color.White.copy(alpha = 0.8f), modifier = Modifier.size(18.dp))
                }
            }
            if (translation == null) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 6.dp)) {
                    CircularProgressIndicator(color = PortalColors.ImmersiveAccent, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                }
            } else {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        translation,
                        color = Color.White,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Medium,
                        lineHeight = 24.sp,
                        modifier = Modifier.weight(1f),
                    )
                    sourceKind?.let { SourceBadge(it) }
                    if (sourceKind != null) {
                        IconButton(onClick = onCopy, modifier = Modifier.size(44.dp)) {
                            Icon(
                                Icons.Filled.ContentCopy,
                                contentDescription = tr(if (copied) "Copied" else "Copy"),
                                tint = if (copied) PortalColors.ImmersiveMint else Color.White.copy(alpha = 0.8f),
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
                Spacer(Modifier.height(2.dp))
            }
        }
    }
}
