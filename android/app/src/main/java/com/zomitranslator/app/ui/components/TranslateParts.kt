package com.zomitranslator.app.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.Coverage
import com.zomitranslator.app.data.ResultSource
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.theme.PortalColors

/** Badge colours shared with iPhone, the Watch and the website. */
object SourceColors {
    val Verified get() = PortalColors.Green
    val Ai get() = PortalColors.Yellow
    val Offline get() = PortalColors.TextMuted
}

/** "Verified", "AI" or "Offline" next to every result. */
@Composable
fun SourceBadge(source: ResultSource, modifier: Modifier = Modifier) {
    val (label, color, icon) = when (source) {
        ResultSource.VERIFIED -> Triple(tr("Verified"), SourceColors.Verified, Icons.Filled.Verified)
        ResultSource.AI -> Triple(tr("AI"), SourceColors.Ai, Icons.Filled.AutoAwesome)
        ResultSource.OFFLINE -> Triple(tr("Offline"), SourceColors.Offline, Icons.Filled.CloudOff)
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .background(color.copy(alpha = 0.14f), RoundedCornerShape(50))
            .border(1.dp, color.copy(alpha = 0.35f), RoundedCornerShape(50))
            .padding(horizontal = 8.dp, vertical = 3.dp)
            .semantics(mergeDescendants = true) { contentDescription = label },
    ) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(13.dp))
        Spacer(Modifier.size(4.dp))
        Text(label, color = color, fontSize = 12.sp, fontWeight = FontWeight.Medium)
    }
}

/** "Verified words: 5 of 7" under an AI sentence. */
@Composable
fun CoverageLine(coverage: Coverage, modifier: Modifier = Modifier) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = modifier) {
        Icon(Icons.Filled.Verified, contentDescription = null, tint = SourceColors.Verified, modifier = Modifier.size(14.dp))
        Spacer(Modifier.size(6.dp))
        Text(
            String.format(tr("Verified words: %d of %d"), coverage.verified, coverage.total),
            color = PortalColors.TextMuted,
            fontSize = 13.sp,
        )
    }
}

/** The big Translate button: sentences translate only when asked. */
@Composable
fun TranslateButton(
    enabled: Boolean,
    busy: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.97f else 1f, label = "translatePress")
    Button(
        onClick = {
            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
            onClick()
        },
        enabled = enabled && !busy,
        interactionSource = interaction,
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = PortalColors.Cyan,
            contentColor = PortalColors.OnPrimary,
            disabledContainerColor = PortalColors.Cyan.copy(alpha = 0.18f),
            disabledContentColor = PortalColors.TextMuted,
        ),
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .scale(scale),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
            if (busy) {
                CircularProgressIndicator(color = PortalColors.TextMuted, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
            } else {
                Icon(Icons.Filled.Translate, contentDescription = null, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.size(10.dp))
            Text(tr("Translate"), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
