import SwiftUI
import AuthenticationServices
import CryptoKit

/// Sign-in with Google, Apple and Facebook through the app's own Supabase Auth.
/// Apple uses the iPhone's native sheet; Google and Facebook use a secure
/// in-app browser (ASWebAuthenticationSession) with PKCE. The same account
/// works on the website and the Android app.
@Observable
final class AuthManager {
    struct User: Codable, Sendable {
        let id: String
        let email: String?
        let name: String?
        let picture: String?
        let verified: Bool?
    }

    enum Provider: String, CaseIterable, Sendable {
        case google, apple, facebook
    }

    private(set) var user: User?
    private(set) var isLoading = true
    private(set) var isSigningIn = false
    /// Providers that have keys set up; the others stay hidden.
    private(set) var enabledProviders: Set<Provider> = []
    private(set) var providersLoaded = false
    var showError = false
    var errorMessage = ""

    private static let callbackScheme = "zomitranslator"
    private var webAuthSession: ASWebAuthenticationSession?
    private var appleCoordinator: AppleSignInCoordinator?

    init() {
        Task {
            await checkAuth()
            await loadProviders()
        }
    }

    /// True when a user is signed in (unlimited translation, synced history).
    var isSignedIn: Bool { user != nil }

    nonisolated static func hasStoredSession() -> Bool {
        KeychainHelper.get("sb_access_token") != nil || KeychainHelper.get("sb_refresh_token") != nil
    }

    // MARK: - Session

    func checkAuth() async {
        defer { isLoading = false }
        // Tokens from the previous sign-in service no longer work.
        KeychainHelper.delete("access_token")
        KeychainHelper.delete("refresh_token")

        if let accessToken = KeychainHelper.get("sb_access_token"),
           let decoded = Self.userFromToken(accessToken) {
            user = decoded
            return
        }
        if KeychainHelper.get("sb_refresh_token") != nil {
            await refreshSession()
        }
    }

    func loadProviders() async {
        guard let url = URL(string: "\(SupabaseAuthConfig.url)/auth/v1/settings") else { return }
        var request = URLRequest(url: url)
        request.setValue(SupabaseAuthConfig.anonKey, forHTTPHeaderField: "apikey")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return }
            let settings = try JSONDecoder().decode(AuthSettingsResponse.self, from: data)
            var enabled: Set<Provider> = []
            if settings.external["google"] == true { enabled.insert(.google) }
            if settings.external["apple"] == true { enabled.insert(.apple) }
            if settings.external["facebook"] == true { enabled.insert(.facebook) }
            enabledProviders = enabled
        } catch {
            // Offline: keep the buttons hidden until the next attempt.
        }
        providersLoaded = true
    }

    /// Current access token, refreshed first if it is about to expire.
    func getAccessToken() async -> String? {
        if let token = KeychainHelper.get("sb_access_token"), Self.userFromToken(token) != nil {
            return token
        }
        guard KeychainHelper.get("sb_refresh_token") != nil else { return nil }
        await refreshSession()
        if let token = KeychainHelper.get("sb_access_token"), Self.userFromToken(token) != nil {
            return token
        }
        return nil
    }

    func signOut() async {
        let token = KeychainHelper.get("sb_access_token")
        clearTokens()
        user = nil
        if let token, let url = URL(string: "\(SupabaseAuthConfig.url)/auth/v1/logout?scope=local") {
            var request = URLRequest(url: url)
            request.httpMethod = "POST"
            request.setValue(SupabaseAuthConfig.anonKey, forHTTPHeaderField: "apikey")
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            _ = try? await URLSession.shared.data(for: request)
        }
    }

    /// Permanently deletes the account and its saved data on the server,
    /// then signs out. Required for App Store guideline 5.1.1(v).
    func deleteAccount() async -> Bool {
        guard let token = await getAccessToken() else {
            setError("Please sign in again, then delete your account.")
            return false
        }
        let base = Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL.isEmpty ? Config.EXPO_PUBLIC_RORK_API_BASE_URL : Config.EXPO_PUBLIC_RORK_FUNCTIONS_URL
        let baseURL = !base.isEmpty ? (base.hasSuffix("/") ? String(base.dropLast()) : base) : "https://zomilanguage-backend.rork.app"
        guard let url = URL(string: "\(baseURL)/api/portal/me") else { return false }

        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        do {
            let (_, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                setError("Your account could not be deleted right now. Please try again, or email support@zomitranslator.com.")
                return false
            }
            clearTokens()
            user = nil
            return true
        } catch {
            setError("Account deletion needs an internet connection. Please try again.")
            return false
        }
    }

    // MARK: - Sign in

    func signIn(provider: Provider) async {
        guard !isSigningIn else { return }
        isSigningIn = true
        defer { isSigningIn = false }
        do {
            switch provider {
            case .apple:
                try await signInWithApple()
            case .google, .facebook:
                try await signInWithBrowser(provider: provider)
            }
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            return
        } catch let error as ASAuthorizationError where error.code == .canceled {
            return
        } catch let error as AuthError {
            setError(error.localizedDescription)
        } catch let error as URLError where error.code == .notConnectedToInternet || error.code == .networkConnectionLost {
            setError("No internet connection. Please try again when you're online.")
        } catch {
            setError("Sign-in could not be completed. Please try again.")
        }
    }

    private func signInWithBrowser(provider: Provider) async throws {
        let verifier = Self.randomURLSafeString(byteCount: 48)
        let challenge = Self.sha256URLSafe(verifier)
        var components = URLComponents(string: "\(SupabaseAuthConfig.url)/auth/v1/authorize")
        var items = [
            URLQueryItem(name: "provider", value: provider.rawValue),
            URLQueryItem(name: "redirect_to", value: "\(Self.callbackScheme)://auth-callback"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "s256"),
        ]
        if provider == .facebook {
            items.append(URLQueryItem(name: "scopes", value: "email public_profile"))
        }
        components?.queryItems = items
        guard let authorizeURL = components?.url else { throw AuthError.invalidURL }

        let code = try await runWebAuthSession(url: authorizeURL)
        let tokens = try await tokenRequest(
            grantType: "pkce",
            body: ["auth_code": code, "code_verifier": verifier]
        )
        store(tokens)
    }

    private func signInWithApple() async throws {
        let rawNonce = Self.randomURLSafeString(byteCount: 32)
        let coordinator = AppleSignInCoordinator()
        appleCoordinator = coordinator
        defer { appleCoordinator = nil }
        let credential = try await coordinator.signIn(hashedNonce: Self.sha256Hex(rawNonce))

        guard let tokenData = credential.identityToken,
              let idToken = String(data: tokenData, encoding: .utf8) else {
            throw AuthError.noCode
        }
        let tokens = try await tokenRequest(
            grantType: "id_token",
            body: ["provider": "apple", "id_token": idToken, "nonce": rawNonce]
        )
        store(tokens)

        // Apple shares the name only the first time; save it to the account.
        if let fullName = credential.fullName {
            let name = PersonNameComponentsFormatter().string(from: fullName).trimmingCharacters(in: .whitespaces)
            if !name.isEmpty { await saveName(name, accessToken: tokens.access_token) }
        }
    }

    private func saveName(_ name: String, accessToken: String) async {
        guard let url = URL(string: "\(SupabaseAuthConfig.url)/auth/v1/user") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(SupabaseAuthConfig.anonKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["data": ["full_name": name]])
        _ = try? await URLSession.shared.data(for: request)
        // The next token carries the name.
        await refreshSession()
    }

    // MARK: - Private helpers

    private func runWebAuthSession(url: URL) async throws -> String {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<String, Error>) in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.callbackScheme) { [weak self] callbackURL, error in
                Task { @MainActor in self?.webAuthSession = nil }
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                guard let callbackURL,
                      let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false) else {
                    continuation.resume(throwing: AuthError.noCode)
                    return
                }
                var params: [String: String] = [:]
                for item in components.queryItems ?? [] { params[item.name] = item.value }
                if let fragment = components.fragment {
                    for pair in fragment.split(separator: "&") {
                        let kv = pair.split(separator: "=", maxSplits: 1).map(String.init)
                        if kv.count == 2 { params[kv[0]] = kv[1].removingPercentEncoding ?? kv[1] }
                    }
                }
                if let code = params["code"] {
                    continuation.resume(returning: code)
                } else if let message = params["error_description"] ?? params["error"] {
                    continuation.resume(throwing: AuthError.provider(message.replacingOccurrences(of: "+", with: " ")))
                } else {
                    continuation.resume(throwing: AuthError.noCode)
                }
            }
            webAuthSession = session
            session.presentationContextProvider = WebAuthPresentationContext.shared
            session.prefersEphemeralWebBrowserSession = false
            if !session.start() {
                continuation.resume(throwing: AuthError.invalidURL)
            }
        }
    }

    private func tokenRequest(grantType: String, body: [String: String]) async throws -> TokenResponse {
        guard let url = URL(string: "\(SupabaseAuthConfig.url)/auth/v1/token?grant_type=\(grantType)") else {
            throw AuthError.invalidURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(SupabaseAuthConfig.anonKey, forHTTPHeaderField: "apikey")
        request.httpBody = try JSONEncoder().encode(body)
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? -1
        guard status == 200 else {
            let err = try? JSONDecoder().decode(SupabaseErrorResponse.self, from: data)
            throw AuthError.server(status: status, message: err?.error_description ?? err?.msg ?? err?.error)
        }
        return try JSONDecoder().decode(TokenResponse.self, from: data)
    }

    private func refreshSession() async {
        guard let refresh = KeychainHelper.get("sb_refresh_token") else {
            user = nil
            return
        }
        do {
            let tokens = try await tokenRequest(grantType: "refresh_token", body: ["refresh_token": refresh])
            store(tokens)
        } catch AuthError.server(let status, _) where (400..<500).contains(status) {
            // The session was revoked or expired: sign out.
            clearTokens()
            user = nil
        } catch {
            // Offline: keep the session; the next call retries.
        }
    }

    private func store(_ tokens: TokenResponse) {
        KeychainHelper.set("sb_access_token", value: tokens.access_token)
        if let refresh = tokens.refresh_token, !refresh.isEmpty {
            KeychainHelper.set("sb_refresh_token", value: refresh)
        }
        user = Self.userFromToken(tokens.access_token, allowNearExpiry: true)
    }

    private func clearTokens() {
        KeychainHelper.delete("sb_access_token")
        KeychainHelper.delete("sb_refresh_token")
    }

    private func setError(_ message: String) {
        errorMessage = message
        showError = true
    }

    /// Reads the user from the token's claims (the server verifies the signature).
    private static func userFromToken(_ token: String, allowNearExpiry: Bool = false) -> User? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var base64 = String(parts[1])
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        while base64.count % 4 != 0 { base64.append("=") }
        guard let data = Data(base64Encoded: base64),
              let payload = try? JSONDecoder().decode(JWTPayload.self, from: data) else { return nil }
        let margin: TimeInterval = allowNearExpiry ? 0 : 60
        guard let exp = payload.exp, Date(timeIntervalSince1970: exp) > Date().addingTimeInterval(margin) else {
            return nil
        }
        let meta = payload.user_metadata
        return User(
            id: payload.sub,
            email: payload.email,
            name: meta?.full_name ?? meta?.name,
            picture: meta?.avatar_url ?? meta?.picture,
            verified: nil
        )
    }

    private static func randomURLSafeString(byteCount: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return base64URL(Data(bytes))
    }

    private static func sha256URLSafe(_ input: String) -> String {
        base64URL(Data(SHA256.hash(data: Data(input.utf8))))
    }

    private static func sha256Hex(_ input: String) -> String {
        SHA256.hash(data: Data(input.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

// MARK: - Configuration

nonisolated enum SupabaseAuthConfig {
    static var url: String {
        let value = Config.EXPO_PUBLIC_SUPABASE_URL
        let base = value.isEmpty ? "https://qozfmfrbjlvmurghgbkb.supabase.co" : value
        return base.hasSuffix("/") ? String(base.dropLast()) : base
    }

    static var anonKey: String {
        let value = Config.EXPO_PUBLIC_SUPABASE_ANON_KEY
        return value.isEmpty ? "sb_publishable_YDMklEgkWSd32wdhiaa1wQ_3ZACnjar" : value
    }
}

// MARK: - Native Sign in with Apple

final class AppleSignInCoordinator: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var continuation: CheckedContinuation<ASAuthorizationAppleIDCredential, Error>?

    func signIn(hashedNonce: String) async throws -> ASAuthorizationAppleIDCredential {
        try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = hashedNonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    nonisolated func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        MainActor.assumeIsolated {
            if let credential = authorization.credential as? ASAuthorizationAppleIDCredential {
                continuation?.resume(returning: credential)
            } else {
                continuation?.resume(throwing: AuthError.noCode)
            }
            continuation = nil
        }
    }

    nonisolated func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        MainActor.assumeIsolated {
            continuation?.resume(throwing: error)
            continuation = nil
        }
    }

    nonisolated func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow } ?? ASPresentationAnchor()
        }
    }
}

// MARK: - Response types

nonisolated private struct JWTPayload: Codable, Sendable {
    struct Meta: Codable, Sendable {
        let full_name: String?
        let name: String?
        let avatar_url: String?
        let picture: String?
    }
    let sub: String
    let email: String?
    let exp: TimeInterval?
    let user_metadata: Meta?
}

nonisolated private struct TokenResponse: Codable, Sendable {
    let access_token: String
    let refresh_token: String?
}

nonisolated private struct SupabaseErrorResponse: Codable, Sendable {
    let error: String?
    let error_description: String?
    let msg: String?
}

nonisolated private struct AuthSettingsResponse: Codable, Sendable {
    let external: [String: Bool]
}

nonisolated enum AuthError: LocalizedError {
    case noCode
    case invalidURL
    case server(status: Int, message: String?)
    case provider(String)

    var errorDescription: String? {
        switch self {
        case .noCode, .invalidURL:
            return "Sign-in could not be completed. Please try again."
        case .server(_, let message):
            if let message, message.lowercased().contains("not enabled") {
                return "This sign-in option is not available yet. Please try another one."
            }
            return "Sign-in could not be completed. Please try again."
        case .provider(let message):
            let lower = message.lowercased()
            if lower.contains("denied") || lower.contains("cancel") { return "Sign-in was cancelled." }
            return "Sign-in could not be completed. Please try again."
        }
    }
}

// MARK: - ASWebAuthenticationSession presentation

final class WebAuthPresentationContext: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = WebAuthPresentationContext()

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow } ?? ASPresentationAnchor()
        }
    }
}
