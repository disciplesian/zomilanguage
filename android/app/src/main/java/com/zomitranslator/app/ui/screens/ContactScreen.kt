package com.zomitranslator.app.ui.screens

import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.BuildConfig
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.ContactApi
import com.zomitranslator.app.data.ContactTopic
import com.zomitranslator.app.ui.components.GlassCard
import com.zomitranslator.app.ui.theme.PortalColors
import kotlinx.coroutines.launch

/** Built-in contact form. Messages are saved first and then emailed to support. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ContactScreen(onBack: () -> Unit) {
    val user by AuthManager.user.collectAsState()
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()

    var topic by rememberSaveable { mutableStateOf(ContactTopic.Question) }
    var name by rememberSaveable { mutableStateOf(user?.name.orEmpty()) }
    var email by rememberSaveable { mutableStateOf(user?.email.orEmpty()) }
    var message by rememberSaveable { mutableStateOf("") }
    var sourceText by rememberSaveable { mutableStateOf("") }
    var translatedText by rememberSaveable { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var sent by rememberSaveable { mutableStateOf(false) }

    val signedIn = user != null
    val emailOk = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$").matches(email.trim())
    val canSend = !sending && message.trim().length >= 5 && (signedIn || emailOk)

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = PortalColors.TextPrimary,
        unfocusedTextColor = PortalColors.TextPrimary,
        focusedBorderColor = PortalColors.Cyan,
        unfocusedBorderColor = PortalColors.GlassBorder,
        focusedLabelColor = PortalColors.Cyan,
        unfocusedLabelColor = PortalColors.TextMuted,
        cursorColor = PortalColors.Cyan,
        focusedContainerColor = PortalColors.GlassFill,
        unfocusedContainerColor = PortalColors.GlassFill,
    )

    fun submit() {
        if (!canSend) return
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        sending = true
        error = null
        scope.launch {
            try {
                ContactApi.send(
                    topic = topic,
                    message = message.trim(),
                    name = name.trim(),
                    email = (user?.email ?: email).trim(),
                    appVersion = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                    deviceInfo = "${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}",
                    sourceText = if (topic == ContactTopic.TranslationFix) sourceText.trim() else "",
                    translatedText = if (topic == ContactTopic.TranslationFix) translatedText.trim() else "",
                )
                sent = true
            } catch (e: ContactApi.ContactException) {
                error = e.message
            } finally {
                sending = false
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            modifier = Modifier
                .widthIn(max = 720.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = PortalColors.TextPrimary)
                }
                Text(
                    "Contact us",
                    color = PortalColors.TextPrimary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { heading() },
                )
            }
            Spacer(Modifier.height(8.dp))

            if (sent) {
                GlassCard(modifier = Modifier.border(1.dp, PortalColors.Green.copy(alpha = 0.4f), RoundedCornerShape(20.dp))) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = PortalColors.Green, modifier = Modifier.size(44.dp))
                        Spacer(Modifier.height(10.dp))
                        Text("Message sent", color = PortalColors.TextPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "Thank you. We'll reply by email, and you can also see our reply in the app.",
                            color = PortalColors.TextSecondary,
                            fontSize = 15.sp,
                            lineHeight = 22.sp,
                        )
                        Spacer(Modifier.height(16.dp))
                        PrimaryButton(label = "Done", enabled = true, busy = false, onClick = onBack)
                    }
                }
                return@Column
            }

            Text(
                "Send us a question, a translation fix or an idea. We read every message.",
                color = PortalColors.TextSecondary,
                fontSize = 15.sp,
                lineHeight = 22.sp,
            )
            Spacer(Modifier.height(16.dp))

            Text("Topic", color = PortalColors.TextMuted, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Spacer(Modifier.height(8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ContactTopic.entries.forEach { item ->
                    val selected = item == topic
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .heightIn(min = 40.dp)
                            .background(if (selected) PortalColors.Cyan else PortalColors.GlassFill, RoundedCornerShape(999.dp))
                            .border(1.dp, if (selected) PortalColors.Cyan else PortalColors.GlassBorder, RoundedCornerShape(999.dp))
                            .clickable(role = Role.RadioButton) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                topic = item
                            }
                            .padding(horizontal = 14.dp),
                    ) {
                        Text(
                            item.label,
                            color = if (selected) PortalColors.Canvas else PortalColors.TextSecondary,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
            Spacer(Modifier.height(16.dp))

            AnimatedVisibility(visible = topic == ContactTopic.TranslationFix) {
                Column {
                    OutlinedTextField(
                        value = sourceText,
                        onValueChange = { sourceText = it.take(1000) },
                        label = { Text("English (or the original text)") },
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = translatedText,
                        onValueChange = { translatedText = it.take(1000) },
                        label = { Text("Zomi shown in the app") },
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))
                }
            }

            OutlinedTextField(
                value = message,
                onValueChange = { message = it.take(4000) },
                label = { Text(if (topic == ContactTopic.TranslationFix) "The better wording, and why" else "Your message") },
                colors = fieldColors,
                minLines = 5,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(120) },
                label = { Text("Your name (optional)") },
                singleLine = true,
                colors = fieldColors,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))
            if (signedIn) {
                Text(
                    "We'll reply to ${user?.email}",
                    color = PortalColors.TextMuted,
                    fontSize = 13.sp,
                )
            } else {
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it.take(200) },
                    label = { Text("Your email, so we can reply") },
                    singleLine = true,
                    isError = email.isNotBlank() && !emailOk,
                    colors = fieldColors,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Send),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            error?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = PortalColors.Red, fontSize = 14.sp, lineHeight = 20.sp)
            }

            Spacer(Modifier.height(18.dp))
            PrimaryButton(label = "Send message", enabled = canSend, busy = sending, onClick = ::submit)
            Spacer(Modifier.height(10.dp))
            Text(
                "The app version and device are added to help us fix problems.",
                color = PortalColors.TextFaint,
                fontSize = 12.sp,
            )
        }
    }
}

@Composable
private fun PrimaryButton(label: String, enabled: Boolean, busy: Boolean, onClick: () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .background(
                if (enabled) PortalColors.Cyan else PortalColors.Cyan.copy(alpha = 0.35f),
                RoundedCornerShape(14.dp),
            )
            .clickable(enabled = enabled && !busy, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp),
    ) {
        if (busy) {
            CircularProgressIndicator(color = PortalColors.Canvas, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
        } else {
            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = null, tint = PortalColors.Canvas, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.size(10.dp))
        Text(label, color = if (enabled) PortalColors.Canvas else Color.White.copy(alpha = 0.7f), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    }
}
