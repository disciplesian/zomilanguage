package com.zomitranslator.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.ChristmasPreviewCard
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.theme.AppThemeId
import com.zomitranslator.app.ui.theme.HolidayDecorations
import com.zomitranslator.app.ui.theme.PortalColors
import com.zomitranslator.app.ui.theme.ThemeStore

/** Settings › Appearance: theme picker and, in season, Christmas decorations. */
@Composable
fun AppearanceScreen(onBack: () -> Unit) {
    val haptics = LocalHapticFeedback.current
    val current = ThemeStore.theme
    val decorations = ThemeStore.decorations

    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            modifier = Modifier
                .widthIn(max = 720.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = tr("Back"), tint = PortalColors.TextPrimary)
                }
                Text(
                    tr("Appearance"),
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { heading() },
                )
            }

            Spacer(Modifier.height(12.dp))
            Section("Theme")
            GlassCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppThemeId.entries.filter { !it.isChristmas || ThemeStore.isChristmasSeason || it == current }.forEach { theme ->
                        ChoiceRow(
                            title = theme.label,
                            subtitle = theme.subtitle,
                            selected = theme == current,
                            swatches = theme.swatches,
                        ) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            ThemeStore.theme = theme
                        }
                    }
                }
            }

            if (ThemeStore.isChristmasSeason) {
                Spacer(Modifier.height(20.dp))
                Section("Christmas decorations")
                ChristmasPreviewCard(decorations)
                Spacer(Modifier.height(10.dp))
                GlassCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        HolidayDecorations.entries.forEach { option ->
                            ChoiceRow(title = option.label, subtitle = null, selected = option == decorations) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                ThemeStore.decorations = option
                            }
                        }
                        Text(
                            tr("With animations turned off, the lights stay lit and there is no snow."),
                            color = PortalColors.TextMuted,
                            fontSize = 13.sp,
                            lineHeight = 18.sp,
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                GlassCard {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        ToggleRow(
                            title = "Greeting card on Translate",
                            checked = ThemeStore.showsGreetingCard,
                            onChange = { ThemeStore.showsGreetingCard = it },
                        )
                        ToggleRow(
                            title = "Christmas opening screen",
                            checked = ThemeStore.showsFestiveSplash,
                            onChange = { ThemeStore.showsFestiveSplash = it },
                        )
                        Text(
                            tr("Shown from December 1 to January 6."),
                            color = PortalColors.TextMuted,
                            fontSize = 13.sp,
                        )
                        if (ThemeStore.decorations.showsTreeAndSnow) {
                            Text(
                                tr("Tap the tree to turn the lights off."),
                                color = PortalColors.TextMuted,
                                fontSize = 13.sp,
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
            Text(
                tr("Text size follows your phone's font size setting."),
                color = PortalColors.TextMuted,
                fontSize = 13.sp,
            )
        }
    }
}

@Composable
private fun ToggleRow(title: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val haptics = LocalHapticFeedback.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clickable { onChange(!checked) }
            .padding(horizontal = 14.dp),
    ) {
        Text(tr(title), color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
        Switch(
            checked = checked,
            onCheckedChange = { haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove); onChange(it) },
            colors = SwitchDefaults.colors(checkedTrackColor = PortalColors.Cyan),
        )
    }
}

@Composable
private fun Section(title: String) {
    Text(
        tr(title),
        color = PortalColors.TextPrimary,
        fontSize = 17.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(bottom = 10.dp).semantics { heading() },
    )
}

@Composable
private fun ChoiceRow(
    title: String,
    subtitle: String?,
    selected: Boolean,
    swatches: List<androidx.compose.ui.graphics.Color> = emptyList(),
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(14.dp)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .background(if (selected) PortalColors.Cyan.copy(alpha = 0.08f) else PortalColors.Wash, shape)
            .border(if (selected) 1.5.dp else 1.dp, if (selected) PortalColors.Cyan else PortalColors.GlassBorder, shape)
            .clickable(role = Role.RadioButton, onClick = onClick)
            .semantics { this.selected = selected }
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        if (swatches.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy((-6).dp)) {
                swatches.forEach { color ->
                    Box(
                        Modifier
                            .size(22.dp)
                            .background(color, CircleShape)
                            .border(1.dp, PortalColors.GlassBorder, CircleShape),
                    )
                }
            }
            Spacer(Modifier.size(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(tr(title), color = PortalColors.TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.Medium)
            if (subtitle != null) {
                Text(tr(subtitle), color = PortalColors.TextMuted, fontSize = 12.sp)
            }
        }
        if (selected) {
            Icon(Icons.Filled.CheckCircle, contentDescription = tr("Selected"), tint = PortalColors.Cyan, modifier = Modifier.size(22.dp))
        }
    }
}
