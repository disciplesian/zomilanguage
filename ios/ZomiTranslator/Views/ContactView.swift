import SwiftUI

/// Built-in contact form. Messages are saved to the support inbox and emailed
/// to support, so nobody needs a mail app.
struct ContactView: View {
    enum Topic: String, CaseIterable, Identifiable {
        case translationFix = "translation_fix"
        case question
        case bug
        case partnership
        case other

        var id: String { rawValue }

        var label: String {
            switch self {
            case .translationFix: return "Translation fix"
            case .question: return "Question"
            case .bug: return "Bug"
            case .partnership: return "Church or school partnership"
            case .other: return "Other"
            }
        }

        var icon: String {
            switch self {
            case .translationFix: return "character.cursor.ibeam"
            case .question: return "questionmark.bubble"
            case .bug: return "ladybug"
            case .partnership: return "building.columns"
            case .other: return "ellipsis.bubble"
            }
        }
    }

    var initialTopic: Topic = .question
    /// From the Translate screen when reporting a translation fix.
    var sourceText: String? = nil
    var translatedText: String? = nil

    @Environment(ThemeManager.self) private var theme
    @Environment(AuthManager.self) private var auth
    @Environment(\.dismiss) private var dismiss

    @State private var topic: Topic = .question
    @State private var name = ""
    @State private var email = ""
    @State private var message = ""
    @State private var trap = ""
    @State private var sending = false
    @State private var errorText: String?
    @State private var sent = false
    @FocusState private var focused: Field?

    enum Field { case name, email, message }

    private var colors: ThemeColors { theme.colors }

    private var signedInEmail: String? {
        guard let value = auth.user?.email, !value.isEmpty else { return nil }
        return value
    }

    private var emailValid: Bool {
        let value = (signedInEmail ?? email).trimmingCharacters(in: .whitespaces)
        return value.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil
    }

    private var canSend: Bool {
        !sending && emailValid && message.trimmingCharacters(in: .whitespacesAndNewlines).count >= 5
    }

    var body: some View {
        ZStack {
            AppBackground(colors: colors, isDark: colors.isDark)
            if sent {
                sentState
            } else {
                form
            }
        }
        .navigationTitle(L("Contact us"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            topic = initialTopic
            if name.isEmpty { name = auth.user?.name ?? "" }
        }
    }

    private var form: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(L("Questions, fixes and ideas reach the Zomi Translator team. We usually reply within a few days."))
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)

                label(L("Topic"))
                FlowRow(spacing: 8) {
                    ForEach(Topic.allCases) { item in
                        let selected = item == topic
                        Button {
                            Haptics.light()
                            topic = item
                        } label: {
                            Label(L(item.label), systemImage: item.icon)
                                .scaledFont(size: 13, weight: selected ? .semibold : .medium)
                                .foregroundStyle(selected ? colors.onPrimary : colors.text)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 40)
                                .background(selected ? colors.primary : colors.card, in: Capsule())
                                .overlay(Capsule().strokeBorder(selected ? .clear : colors.glassBorder, lineWidth: 1))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .accessibilityAddTraits(selected ? .isSelected : [])
                    }
                }

                if topic == .translationFix, let sourceText, !sourceText.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(sourceText)
                            .scaledFont(size: 15)
                            .foregroundStyle(colors.textSecondary)
                        if let translatedText, !translatedText.isEmpty {
                            Text(translatedText)
                                .scaledFont(size: 17, weight: .medium)
                                .foregroundStyle(colors.text)
                        }
                        Text(L("This translation is attached to your message."))
                            .scaledFont(size: 12)
                            .foregroundStyle(colors.textMuted)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(colors.card, in: .rect(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1))
                }

                label(L("Your name"))
                field {
                    TextField(L("Optional"), text: $name)
                        .textContentType(.name)
                        .focused($focused, equals: .name)
                        .submitLabel(.next)
                        .onSubmit { focused = signedInEmail == nil ? .email : .message }
                }

                label(L("Email"))
                if let signedInEmail {
                    HStack {
                        Text(signedInEmail)
                            .scaledFont(size: 16)
                            .foregroundStyle(colors.text)
                        Spacer()
                        Image(systemName: "checkmark.seal.fill")
                            .foregroundStyle(colors.success)
                            .accessibilityLabel(L("Signed in"))
                    }
                    .padding(14)
                    .background(colors.card, in: .rect(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1))
                } else {
                    field {
                        TextField(L("So we can reply"), text: $email)
                            .keyboardType(.emailAddress)
                            .textContentType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focused, equals: .email)
                            .submitLabel(.next)
                            .onSubmit { focused = .message }
                    }
                }

                label(L("Message"))
                field {
                    TextField(L("How can we help?"), text: $message, axis: .vertical)
                        .lineLimit(5...12)
                        .focused($focused, equals: .message)
                }

                // Hidden from people; bots fill it in.
                TextField("", text: $trap)
                    .frame(width: 1, height: 1)
                    .opacity(0.01)
                    .accessibilityHidden(true)
                    .allowsHitTesting(false)

                if let errorText {
                    Text(errorText)
                        .scaledFont(size: 13, weight: .medium)
                        .foregroundStyle(colors.error)
                }

                Button(action: send) {
                    HStack(spacing: 8) {
                        if sending { ProgressView().tint(colors.onPrimary) }
                        Text(sending ? L("Sending…") : L("Send message"))
                            .scaledFont(size: 16, weight: .semibold)
                    }
                    .foregroundStyle(colors.onPrimary)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(colors.primary.opacity(canSend || sending ? 1 : 0.45), in: .rect(cornerRadius: 14))
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(!canSend)

                VStack(alignment: .leading, spacing: 4) {
                    Text(L("You can also reach us at"))
                    Text("support@zomitranslator.com · zomitranslator.com")
                        .textSelection(.enabled)
                }
                .scaledFont(size: 12)
                .foregroundStyle(colors.textMuted)
            }
            .padding(16)
            .padding(.bottom, 32)
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private var sentState: some View {
        VStack(spacing: 16) {
            Image(systemName: "paperplane.circle.fill")
                .font(.system(size: 64))
                .foregroundStyle(colors.success)
                .symbolEffect(.bounce, value: sent)
                .accessibilityHidden(true)
            Text(L("Message sent"))
                .scaledFont(size: 22, weight: .semibold)
                .foregroundStyle(colors.text)
            Text(L("Thank you. We'll reply by email."))
                .scaledFont(size: 15)
                .foregroundStyle(colors.textSecondary)
                .multilineTextAlignment(.center)
            Button {
                dismiss()
            } label: {
                Text(L("Done"))
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(colors.onPrimary)
                    .frame(width: 200, height: 50)
                    .background(colors.primary, in: .rect(cornerRadius: 14))
            }
            .buttonStyle(PressableButtonStyle())
            .padding(.top, 8)
        }
        .padding(32)
        .transition(.scale.combined(with: .opacity))
    }

    private func label(_ text: String) -> some View {
        Text(text)
            .scaledFont(size: 13, weight: .semibold)
            .foregroundStyle(colors.textSecondary)
            .padding(.bottom, -12)
    }

    private func field<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .scaledFont(size: 16)
            .foregroundStyle(colors.text)
            .padding(14)
            .background(colors.card, in: .rect(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(colors.glassBorder, lineWidth: 1))
    }

    private func send() {
        guard canSend else { return }
        focused = nil
        sending = true
        errorText = nil
        let device = UIDevice.current
        let deviceInfo = "\(device.model), \(device.systemName) \(device.systemVersion)"
        let address = signedInEmail ?? email.trimmingCharacters(in: .whitespaces)
        Task {
            do {
                try await CommunityService.contact(
                    topic: topic.rawValue,
                    name: name.trimmingCharacters(in: .whitespaces),
                    email: address,
                    message: message.trimmingCharacters(in: .whitespacesAndNewlines),
                    trap: trap,
                    sourceText: topic == .translationFix ? sourceText : nil,
                    translatedText: topic == .translationFix ? translatedText : nil,
                    deviceInfo: deviceInfo,
                    appVersion: AppInfo.version
                )
                Haptics.success()
                withAnimation(.spring(response: 0.4, dampingFraction: 0.8)) { sent = true }
            } catch {
                Haptics.light()
                errorText = error.localizedDescription
            }
            sending = false
        }
    }
}
