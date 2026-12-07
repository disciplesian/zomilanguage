package com.zomitranslator.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.data.FeedbackItem
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.theme.PortalColors

private enum class InboxFilter(val label: String) { OPEN("Open"), DONE("Done"), ALL("All") }

private fun FeedbackItem.isOpen() = status == "new" || status == "in_progress"

private fun typeLabel(type: String) = when (type) {
    "translation" -> "Translation fix"
    "bug" -> "Bug"
    "feature" -> "Idea"
    else -> "Question"
}

/** Admin inbox for contact-form messages: read, reply, mark done or email. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ContactInboxSection(
    items: List<FeedbackItem>,
    isWorking: Boolean,
    notice: String?,
    onDismissNotice: () -> Unit,
    onReply: (id: String, reply: String, onDone: () -> Unit) -> Unit,
    onStatus: (id: String, status: String) -> Unit,
) {
    var filter by rememberSaveable { mutableStateOf(InboxFilter.OPEN) }
    val shown = when (filter) {
        InboxFilter.OPEN -> items.filter { it.isOpen() }
        InboxFilter.DONE -> items.filter { !it.isOpen() }
        InboxFilter.ALL -> items
    }
    val openCount = items.count { it.isOpen() }

    GlassCard {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Inbox, contentDescription = null, tint = PortalColors.Pink, modifier = Modifier.size(20.dp))
                Spacer(Modifier.size(8.dp))
                Text(
                    "Contact inbox",
                    color = PortalColors.TextPrimary,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f).semantics { heading() },
                )
                if (openCount > 0) {
                    Text(
                        "$openCount open",
                        color = PortalColors.OnPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .background(PortalColors.Pink, RoundedCornerShape(50))
                            .padding(horizontal = 10.dp, vertical = 3.dp),
                    )
                }
            }
            Spacer(Modifier.height(10.dp))

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                InboxFilter.entries.forEach { option ->
                    val selected = option == filter
                    Text(
                        option.label,
                        color = if (selected) PortalColors.OnPrimary else PortalColors.TextSecondary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier
                            .heightIn(min = 36.dp)
                            .background(if (selected) PortalColors.Cyan else PortalColors.Wash, RoundedCornerShape(50))
                            .border(1.dp, if (selected) PortalColors.Cyan else PortalColors.GlassBorder, RoundedCornerShape(50))
                            .clickable { filter = option }
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                    )
                }
            }

            notice?.let {
                Spacer(Modifier.height(10.dp))
                Text(
                    it,
                    color = PortalColors.Green,
                    fontSize = 13.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(PortalColors.Green.copy(alpha = 0.10f), RoundedCornerShape(12.dp))
                        .clickable(onClick = onDismissNotice)
                        .padding(12.dp),
                )
            }

            Spacer(Modifier.height(10.dp))
            if (shown.isEmpty()) {
                Text(
                    if (filter == InboxFilter.OPEN) "No open messages. You're all caught up." else "Nothing here yet.",
                    color = PortalColors.TextFaint,
                    fontSize = 14.sp,
                )
            } else {
                shown.take(40).forEach { item ->
                    InboxRow(item, isWorking, onReply, onStatus)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun InboxRow(
    item: FeedbackItem,
    isWorking: Boolean,
    onReply: (id: String, reply: String, onDone: () -> Unit) -> Unit,
    onStatus: (id: String, status: String) -> Unit,
) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    var expanded by rememberSaveable(item.id) { mutableStateOf(false) }
    var reply by rememberSaveable(item.id) { mutableStateOf("") }
    val shape = RoundedCornerShape(14.dp)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 10.dp)
            .background(PortalColors.Wash, shape)
            .border(1.dp, PortalColors.GlassBorder, shape)
            .clickable { expanded = !expanded }
            .padding(14.dp),
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Tag(typeLabel(item.type), PortalColors.Cyan)
            Tag(if (item.isOpen()) "Open" else "Done", if (item.isOpen()) PortalColors.Pink else PortalColors.Green)
            if (item.emailed == false) Tag("Email not sent yet", PortalColors.Yellow)
            if (!item.reply.isNullOrBlank()) Tag("Replied", PortalColors.Green)
        }
        Spacer(Modifier.height(6.dp))
        Text(
            item.name?.takeIf { it.isNotBlank() } ?: item.email.ifBlank { "Guest" },
            color = PortalColors.TextPrimary,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
        )
        if (item.email.isNotBlank()) Text(item.email, color = PortalColors.TextFaint, fontSize = 12.sp)
        Text(item.createdAt.take(16).replace('T', ' '), color = PortalColors.TextFaint, fontSize = 12.sp)
        Spacer(Modifier.height(6.dp))
        if (item.title.isNotBlank()) {
            Text(item.title, color = PortalColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
        }
        Text(
            item.content,
            color = PortalColors.TextSecondary,
            fontSize = 14.sp,
            lineHeight = 20.sp,
            maxLines = if (expanded) Int.MAX_VALUE else 3,
        )

        if (!item.reply.isNullOrBlank()) {
            Spacer(Modifier.height(8.dp))
            Column(
                Modifier
                    .fillMaxWidth()
                    .background(PortalColors.Green.copy(alpha = 0.08f), RoundedCornerShape(10.dp))
                    .padding(10.dp),
            ) {
                Text("Your reply", color = PortalColors.Green, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Text(item.reply, color = PortalColors.TextSecondary, fontSize = 14.sp)
            }
        }

        if (expanded) {
            listOfNotNull(item.appVersion, item.deviceInfo).filter { it.isNotBlank() }.takeIf { it.isNotEmpty() }?.let {
                Spacer(Modifier.height(6.dp))
                Text(it.joinToString(" · "), color = PortalColors.TextFaint, fontSize = 12.sp)
            }
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = reply,
                onValueChange = { reply = it.take(4000) },
                placeholder = { Text("Write a reply…", color = PortalColors.TextFaint) },
                minLines = 3,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = PortalColors.TextPrimary,
                    unfocusedTextColor = PortalColors.TextPrimary,
                    focusedBorderColor = PortalColors.Cyan,
                    unfocusedBorderColor = PortalColors.GlassBorder,
                    cursorColor = PortalColors.Cyan,
                    focusedContainerColor = PortalColors.Surface,
                    unfocusedContainerColor = PortalColors.Surface,
                ),
            )
            Text(
                "They'll see it under My messages in the app.",
                color = PortalColors.TextFaint,
                fontSize = 12.sp,
                modifier = Modifier.padding(top = 4.dp),
            )
            Spacer(Modifier.height(8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        onReply(item.id, reply) { reply = "" }
                    },
                    enabled = !isWorking && reply.trim().length >= 2,
                    colors = ButtonDefaults.buttonColors(containerColor = PortalColors.Cyan, contentColor = PortalColors.OnPrimary),
                    modifier = Modifier.heightIn(min = 44.dp),
                ) {
                    Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(6.dp))
                    Text("Send reply", fontWeight = FontWeight.SemiBold)
                }
                OutlinedButton(
                    onClick = { onStatus(item.id, if (item.isOpen()) "resolved" else "new") },
                    enabled = !isWorking,
                    modifier = Modifier.heightIn(min = 44.dp),
                ) {
                    Text(if (item.isOpen()) "Mark done" else "Reopen", color = PortalColors.TextPrimary)
                }
                if (item.email.isNotBlank()) {
                    OutlinedButton(
                        onClick = {
                            val subject = Uri.encode("Re: ${item.title.ifBlank { "Your message to Zomi Translator" }}")
                            val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:${item.email}?subject=$subject"))
                            runCatching { context.startActivity(intent) }
                        },
                        modifier = Modifier.heightIn(min = 44.dp),
                    ) {
                        Icon(Icons.Filled.Email, contentDescription = null, tint = PortalColors.TextPrimary, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(6.dp))
                        Text("Email", color = PortalColors.TextPrimary)
                    }
                }
            }
        }
    }
}

@Composable
private fun Tag(text: String, color: Color) {
    Text(
        text,
        color = color,
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .background(color.copy(alpha = 0.12f), RoundedCornerShape(50))
            .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}
