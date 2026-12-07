package com.zomitranslator.app.ui.screens

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.zomitranslator.app.data.AdminOverview
import com.zomitranslator.app.data.AuthManager
import com.zomitranslator.app.data.FeedbackItem
import com.zomitranslator.app.data.PortalApi
import com.zomitranslator.app.data.PortalUserRecord
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AdminUiState(
    val overview: AdminOverview? = null,
    val users: List<PortalUserRecord> = emptyList(),
    val feedback: List<FeedbackItem> = emptyList(),
    val notice: String? = null,
    val isLoading: Boolean = true,
    val isAdmin: Boolean = false,
    val isWorking: Boolean = false,
    val error: String? = null,
)

class AdminViewModel : ViewModel() {

    private val _uiState = MutableStateFlow(AdminUiState())
    val uiState: StateFlow<AdminUiState> = _uiState.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            try {
                val token = AuthManager.accessToken()
                    ?: throw IllegalStateException("Your session expired. Please sign in again.")

                val profile = PortalApi.profile(token)
                if (profile.role != "admin") {
                    _uiState.update { it.copy(isLoading = false, isAdmin = false) }
                    return@launch
                }

                val overview = PortalApi.adminOverview(token)
                val users = PortalApi.adminUsers(token)
                val feedback = runCatching { PortalApi.adminFeedback(token) }.getOrDefault(emptyList())
                _uiState.update {
                    it.copy(
                        overview = overview,
                        users = users,
                        feedback = feedback,
                        isAdmin = true,
                        isLoading = false,
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = e.message ?: "Could not load the dashboard.",
                    )
                }
            }
        }
    }

    fun setRole(userId: String, role: String) {
        runAdminAction { token -> PortalApi.setRole(token, userId, role) }
    }

    fun decideVerification(userId: String, decision: String) {
        runAdminAction { token -> PortalApi.decideVerification(token, userId, decision) }
    }

    fun replyFeedback(id: String, reply: String, onDone: () -> Unit) {
        runInboxAction("Reply saved. They'll see it under My messages.", onDone) { token ->
            PortalApi.replyFeedback(token, id, reply.trim())
        }
    }

    fun setFeedbackStatus(id: String, status: String) {
        runInboxAction(null, {}) { token -> PortalApi.updateFeedback(token, id, status) }
    }

    fun dismissNotice() = _uiState.update { it.copy(notice = null) }

    private fun runInboxAction(notice: String?, onDone: () -> Unit, action: suspend (String) -> Unit) {
        viewModelScope.launch {
            _uiState.update { it.copy(isWorking = true, error = null) }
            try {
                val token = AuthManager.accessToken()
                    ?: throw IllegalStateException("Your session expired. Please sign in again.")
                action(token)
                val feedback = PortalApi.adminFeedback(token)
                _uiState.update { it.copy(feedback = feedback, isWorking = false, notice = notice) }
                onDone()
            } catch (e: Exception) {
                _uiState.update { it.copy(isWorking = false, error = e.message ?: "That action failed.") }
            }
        }
    }

    private fun runAdminAction(action: suspend (String) -> Unit) {
        viewModelScope.launch {
            _uiState.update { it.copy(isWorking = true, error = null) }
            try {
                val token = AuthManager.accessToken()
                    ?: throw IllegalStateException("Your session expired. Please sign in again.")
                action(token)
                val overview = PortalApi.adminOverview(token)
                val users = PortalApi.adminUsers(token)
                _uiState.update {
                    it.copy(overview = overview, users = users, isWorking = false)
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(isWorking = false, error = e.message ?: "That action failed.")
                }
            }
        }
    }
}
