package com.zomitranslator.app.ui.navigation

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.zomitranslator.app.R
import com.zomitranslator.app.ui.components.HolidayGarland
import com.zomitranslator.app.ui.components.HolidayTree
import com.zomitranslator.app.ui.components.SnowfallOverlay
import com.zomitranslator.app.ui.components.MoonlightOverlay
import com.zomitranslator.app.ui.theme.ThemeStore
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zomitranslator.app.data.TranslateInbox
import com.zomitranslator.app.data.tr
import com.zomitranslator.app.ui.components.PortalBackground
import com.zomitranslator.app.ui.screens.AboutScreen
import com.zomitranslator.app.ui.screens.AdminScreen
import com.zomitranslator.app.ui.screens.AppearanceScreen
import com.zomitranslator.app.ui.screens.CameraTranslateScreen
import com.zomitranslator.app.ui.screens.ConversationScreen
import com.zomitranslator.app.ui.screens.DocumentDetailScreen
import com.zomitranslator.app.ui.screens.DocumentsScreen
import com.zomitranslator.app.ui.screens.DictionaryScreen
import com.zomitranslator.app.ui.screens.ContactScreen
import com.zomitranslator.app.ui.screens.HelpScreen
import com.zomitranslator.app.ui.screens.HistoryScreen
import com.zomitranslator.app.ui.screens.PrivacyScreen
import com.zomitranslator.app.ui.screens.SettingsScreen
import com.zomitranslator.app.ui.screens.TermsScreen
import com.zomitranslator.app.ui.screens.TranslateScreen
import com.zomitranslator.app.ui.screens.learn.FlashcardsScreen
import com.zomitranslator.app.ui.screens.learn.LearnRoutes
import com.zomitranslator.app.ui.screens.learn.LearnScreen
import com.zomitranslator.app.ui.screens.learn.PhraseTopicScreen
import com.zomitranslator.app.ui.screens.learn.PhrasebookScreen
import com.zomitranslator.app.ui.screens.learn.QuizScreen
import com.zomitranslator.app.ui.theme.PortalColors

private data class Destination(val route: String, val label: String, val icon: ImageVector)

private val DESTINATIONS = listOf(
    Destination("translate", "Translate", Icons.Filled.Translate),
    Destination("dictionary", "Dictionary", Icons.AutoMirrored.Filled.MenuBook),
    Destination(LearnRoutes.HOME, "Learn", Icons.Filled.School),
    Destination("history", "History", Icons.Filled.History),
    Destination("settings", "Settings", Icons.Filled.Settings),
)

private fun NavHostController.openTab(route: String) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/** Translate · Dictionary · Learn · History · Settings. Bottom bar on phones, a side
 *  rail on tablets, foldables, and Chromebooks. Free to use without sign-in. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun AppNavigation(initialRoute: String? = null) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val focusManager = LocalFocusManager.current

    LaunchedEffect(initialRoute) {
        if (initialRoute != null && initialRoute in DESTINATIONS.map { it.route }) navController.openTab(initialRoute)
    }
    LaunchedEffect(currentRoute) { focusManager.clearFocus() }

    // Shared or selected text goes to the Translate tab, which picks it up.
    val handoff by TranslateInbox.pending.collectAsStateWithLifecycle()
    LaunchedEffect(handoff) {
        if (handoff != null && currentRoute != null && currentRoute != "translate") navController.openTab("translate")
    }

    val tabRoute = when (currentRoute) {
        "about", "privacy", "terms", "help", "admin", "contact", "appearance" -> "settings"
        else -> if (currentRoute?.startsWith("learn") == true) LearnRoutes.HOME else currentRoute
    }

    // Documents, camera and conversation take the whole screen.
    val immersive = currentRoute == "documents" || currentRoute?.startsWith("document/") == true ||
        currentRoute == "camera" || currentRoute == "conversation"

    PortalBackground {
        BoxWithConstraints(modifier = Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }) {
            val wide = maxWidth >= 600.dp
            val host: @Composable (Modifier) -> Unit = { m ->
                NavHost(navController = navController, startDestination = "translate", modifier = m) {
                    composable("translate") {
                        TranslateScreen(
                            onOpenSettings = { navController.openTab("settings") },
                            onOpen = { navController.navigate(it) },
                            onLookup = { word ->
                                com.zomitranslator.app.ui.screens.DictionaryLookup.pending.value = word
                                navController.openTab("dictionary")
                            },
                        )
                    }
                    composable("documents") {
                        DocumentsScreen(
                            onBack = { navController.popBackStack() },
                            onOpenDocument = { navController.navigate("document/$it") },
                            onOpenSettings = { navController.openTab("settings") },
                        )
                    }
                    composable("document/{id}") { entry ->
                        DocumentDetailScreen(id = entry.arguments?.getString("id").orEmpty(), onBack = { navController.popBackStack() })
                    }
                    composable("camera") {
                        CameraTranslateScreen(
                            isZomiToEnglishInitially = true,
                            onClose = { navController.popBackStack() },
                        )
                    }
                    composable("conversation") {
                        ConversationScreen(onClose = { navController.popBackStack() })
                    }
                    composable("dictionary") { DictionaryScreen() }
                    composable(LearnRoutes.HOME) { LearnScreen(onOpen = { navController.navigate(it) }) }
                    composable(LearnRoutes.CARDS) { entry ->
                        FlashcardsScreen(topic = entry.arguments?.getString("topic") ?: "all", onBack = { navController.popBackStack() })
                    }
                    composable(LearnRoutes.QUIZ) { entry ->
                        QuizScreen(topic = entry.arguments?.getString("topic") ?: "all", onBack = { navController.popBackStack() })
                    }
                    composable(LearnRoutes.PHRASEBOOK) {
                        PhrasebookScreen(
                            onBack = { navController.popBackStack() },
                            onOpenTopic = { navController.navigate(LearnRoutes.phrases(it)) },
                        )
                    }
                    composable(LearnRoutes.PHRASES) { entry ->
                        PhraseTopicScreen(id = entry.arguments?.getString("id").orEmpty(), onBack = { navController.popBackStack() })
                    }
                    composable("history") { HistoryScreen(onStartTranslating = { navController.openTab("translate") }) }
                    composable("settings") { SettingsScreen(onOpen = { navController.navigate(it) }) }
                    composable("admin") { AdminScreen() }
                    composable("about") { AboutScreen(onBack = { navController.popBackStack() }) }
                    composable("privacy") { PrivacyScreen(onBack = { navController.popBackStack() }) }
                    composable("terms") { TermsScreen(onBack = { navController.popBackStack() }) }
                    composable("help") {
                        HelpScreen(
                            onBack = { navController.popBackStack() },
                            onContact = { navController.navigate("contact") },
                        )
                    }
                    composable("contact") { ContactScreen(onBack = { navController.popBackStack() }) }
                    composable("appearance") { AppearanceScreen(onBack = { navController.popBackStack() }) }
                }
            }

            val decorations = ThemeStore.decorations
            val shell: @Composable (Modifier) -> Unit = { m ->
                Column(m) {
                    AppTopBar(
                        showTree = decorations.showsTreeAndSnow,
                        onLogo = { navController.openTab("translate") },
                    )
                    if (decorations.showsLights) HolidayGarland()
                    host(Modifier.weight(1f))
                }
            }

            if (immersive) {
                host(Modifier.fillMaxSize())
            } else if (wide) {
                Scaffold(containerColor = Color.Transparent) { padding ->
                    Row(modifier = Modifier.fillMaxSize().padding(padding)) {
                        NavigationRail(containerColor = PortalColors.Canvas.copy(alpha = 0.95f)) {
                            DESTINATIONS.forEach { destination ->
                                NavigationRailItem(
                                    selected = tabRoute == destination.route,
                                    onClick = { navController.openTab(destination.route) },
                                    icon = { Icon(destination.icon, contentDescription = null) },
                                    label = { Text(tr(destination.label)) },
                                    colors = NavigationRailItemDefaults.colors(
                                        selectedIconColor = PortalColors.OnPrimary,
                                        selectedTextColor = PortalColors.Cyan,
                                        indicatorColor = PortalColors.Cyan,
                                        unselectedIconColor = PortalColors.TextMuted,
                                        unselectedTextColor = PortalColors.TextMuted,
                                    ),
                                )
                            }
                        }
                        shell(Modifier.weight(1f))
                    }
                }
            } else {
                Scaffold(
                    containerColor = Color.Transparent,
                    bottomBar = {
                        NavigationBar(containerColor = PortalColors.Canvas.copy(alpha = 0.95f)) {
                            DESTINATIONS.forEach { destination ->
                                NavigationBarItem(
                                    selected = tabRoute == destination.route,
                                    onClick = { navController.openTab(destination.route) },
                                    icon = { Icon(destination.icon, contentDescription = null) },
                                    label = { Text(tr(destination.label)) },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = PortalColors.OnPrimary,
                                        selectedTextColor = PortalColors.Cyan,
                                        indicatorColor = PortalColors.Cyan,
                                        unselectedIconColor = PortalColors.TextMuted,
                                        unselectedTextColor = PortalColors.TextMuted,
                                    ),
                                )
                            }
                        }
                    },
                ) { padding ->
                    shell(Modifier.padding(padding))
                }
            }

            if (!immersive && decorations.showsTreeAndSnow) SnowfallOverlay()
            if (!immersive && ThemeStore.isMoonlit) MoonlightOverlay()
        }
    }
}

/** Slim bar with the hornbill mark and the app name; tapping it returns to Translate. */
@Composable
private fun AppTopBar(showTree: Boolean, onLogo: () -> Unit) {
    val haptics = LocalHapticFeedback.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .heightIn(min = 44.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(role = Role.Button) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onLogo()
                }
                .semantics { contentDescription = tr("Zomi Translator, go to Translate") }
                .padding(horizontal = 4.dp, vertical = 4.dp),
        ) {
            Image(
                painter = painterResource(R.drawable.zomi_mark),
                contentDescription = null,
                modifier = Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                "Zomi Translator",
                color = PortalColors.TextPrimary,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        if (showTree) {
            Spacer(Modifier.width(2.dp))
            // Tapping the tree turns the room lights off and on.
            HolidayTree(size = 24.dp)
        }
    }
}
