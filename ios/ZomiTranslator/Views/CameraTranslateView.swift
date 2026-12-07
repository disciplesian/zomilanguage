@preconcurrency import AVFoundation
import PhotosUI
import SwiftUI

/// How the camera turns a photo into Zomi or English.
enum ScanMode: String, CaseIterable, Identifiable {
    /// Words and labels from the dictionary, sentences in full with the AI.
    case smart
    /// Every line translated in full, in the original order.
    case text
    /// Tap a word for its verified dictionary meaning. No AI, works offline.
    case dictionary

    var id: String { rawValue }

    var label: String {
        switch self {
        case .smart: return "Smart"
        case .text: return "Text"
        case .dictionary: return "Dictionary"
        }
    }
}

/// Point at a sign, letter or notice: a laser sweeps while the photo is read,
/// turns mint when the text is locked in, then each line is translated.
struct CameraTranslateView: View {
    /// The translator's current direction when the screen opens.
    let isZomiToEnglishInitially: Bool
    /// Called with the full translated text when the person taps Done.
    let onFinish: ((String) -> Void)?

    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @AppStorage("camera_scan_mode") private var modeRaw = ScanMode.smart.rawValue
    @State private var isZomiToEnglish = true
    @State private var camera = CameraController()
    @State private var permissionDenied = false
    @State private var showPicker = false
    @State private var capturedImage: UIImage?
    @State private var isReading = false
    @State private var lines: [CameraLine] = []
    @State private var errorText: String?
    @State private var translatingLineId: UUID?
    @State private var cancelTask: Task<Void, Never>?
    @State private var selectedWord: WordMeaning?
    @State private var copiedAll = false
    @State private var shutterFlash = false
    @AppStorage("camera_live_text") private var liveTextOn = true
    @State private var liveResult: CameraLine?
    @State private var liveTask: Task<Void, Never>?
    @State private var liveCopied = false

    struct CameraLine: Identifiable, Equatable {
        let id = UUID()
        let source: String
        var translation: String?
        var sourceKind: ResultSource?
    }

    struct WordMeaning: Identifiable, Equatable {
        let id = UUID()
        let word: String
        let meanings: [String]
    }

    private var mode: ScanMode { ScanMode(rawValue: modeRaw) ?? .smart }
    private var locked: Bool { !lines.isEmpty && !isReading }

    static let mint = Color(hex: 0x5EE6B0)
    private static let scanBackground = Color(hex: 0x0D1018)

    var body: some View {
        ZStack {
            Self.scanBackground.ignoresSafeArea()
            if let image = capturedImage {
                resultView(image)
            } else {
                viewfinder
            }
            if shutterFlash {
                Color.white.ignoresSafeArea().allowsHitTesting(false).transition(.opacity)
            }
        }
        .preferredColorScheme(.dark)
        .onAppear {
            isZomiToEnglish = isZomiToEnglishInitially
            camera.onPhoto = { image in
                if let image {
                    handleImage(image)
                } else {
                    errorText = L("That didn't work. Please try again.")
                }
            }
            camera.start(onReady: { ready in
                permissionDenied = !ready && camera.accessDenied
                updateLiveText()
            })
        }
        .onDisappear {
            cancelTask?.cancel()
            liveTask?.cancel()
            camera.setLiveText(false)
            camera.stop()
        }
        .onChange(of: liveTextOn) { _, _ in updateLiveText() }
        .onChange(of: capturedImage == nil) { _, _ in updateLiveText() }
        .onChange(of: isZomiToEnglish) { _, _ in closeLiveResult() }
        .onChange(of: modeRaw) { _, _ in closeLiveResult() }
        .photosPicker(isPresented: $showPicker, selection: Binding(
            get: { nil },
            set: { item in
                if let item { loadLibraryPhoto(item) }
            }
        ), matching: .images)
        .sheet(item: $selectedWord) { word in
            wordSheet(word)
                .presentationDetents([.height(260), .medium])
        }
        .sensoryFeedback(.success, trigger: locked) { _, new in new }
    }

    // MARK: - Viewfinder

    private var viewfinder: some View {
        VStack(spacing: 0) {
            topBar
            ZStack {
                if permissionDenied || !camera.hasCamera {
                    noCamera
                } else {
                    CameraPreview(session: camera.session)
                    ScanFrame(locked: false, active: !liveTextOn, reduceMotion: reduceMotion, accent: theme.colors.primary)
                        .padding(28)
                        .allowsHitTesting(false)
                    if liveTextOn {
                        liveTextOverlay
                        liveTextChrome
                    }
                }
            }
            .clipShape(.rect(cornerRadius: 24))
            .padding(.horizontal, 10)
            shutterBar
        }
    }

    private var topBar: some View {
        HStack(spacing: 10) {
            circleButton("xmark", label: L("Close")) {
                dismiss()
            }

            directionPicker

            Spacer(minLength: 0)

            if capturedImage == nil && camera.hasCamera && !permissionDenied {
                circleButton(liveTextOn ? "text.viewfinder" : "viewfinder", label: L("Live text"), highlighted: liveTextOn) {
                    liveTextOn.toggle()
                }
                if camera.hasFlash {
                    circleButton(camera.flashOn ? "bolt.fill" : "bolt.slash", label: L("Flash"), highlighted: camera.flashOn) {
                        camera.flashOn.toggle()
                    }
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    private func circleButton(_ icon: String, label: String, highlighted: Bool = false, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.light()
            action()
        } label: {
            Image(systemName: icon)
                .font(.body.weight(.semibold))
                .foregroundStyle(highlighted ? Color(hex: 0xF2C14E) : .white)
                .frame(width: 44, height: 44)
                .background(.white.opacity(0.14), in: Circle())
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(label)
    }

    private var directionPicker: some View {
        HStack(spacing: 0) {
            pill("Zomi", selected: isZomiToEnglish, action: { isZomiToEnglish = true })
            Image(systemName: "arrow.right")
                .font(.caption.weight(.bold))
                .foregroundStyle(.white.opacity(0.7))
            pill("English", selected: !isZomiToEnglish, action: { isZomiToEnglish = false })
        }
        .background(.white.opacity(0.14), in: Capsule())
        .accessibilityElement(children: .contain)
        .accessibilityLabel(L("Translate from"))
    }

    private func pill(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.light()
            action()
        } label: {
            Text(title)
                .scaledFont(size: 13, weight: selected ? .semibold : .regular)
                .foregroundStyle(selected ? Self.scanBackground : .white)
                .padding(.horizontal, 12)
                .frame(minHeight: 36)
                .background(selected ? AnyShapeStyle(Color.white) : AnyShapeStyle(.clear), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var modePicker: some View {
        HStack(spacing: 4) {
            ForEach(ScanMode.allCases) { item in
                let selected = item == mode
                Button {
                    Haptics.light()
                    withAnimation(.snappy) { modeRaw = item.rawValue }
                } label: {
                    Text(L(item.label))
                        .scaledFont(size: 13, weight: selected ? .semibold : .medium)
                        .foregroundStyle(selected ? Color(hex: 0xF2C14E) : .white.opacity(0.75))
                        .padding(.horizontal, 14)
                        .frame(minHeight: 34)
                        .background(selected ? AnyShapeStyle(.white.opacity(0.14)) : AnyShapeStyle(.clear), in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .padding(3)
        .background(.black.opacity(0.35), in: Capsule())
    }

    private var modeHint: String {
        switch mode {
        case .smart: return L("Words use the dictionary. Sentences are translated in full.")
        case .text: return L("Every line is translated in full, in order.")
        case .dictionary: return L("Tap any word for its dictionary meaning. Works offline.")
        }
    }

    private var shutterBar: some View {
        VStack(spacing: 14) {
            modePicker
            Text(modeHint)
                .scaledFont(size: 12)
                .foregroundStyle(.white.opacity(0.7))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 24)
            HStack {
                circleButton("photo.on.rectangle", label: L("Choose a photo")) {
                    showPicker = true
                }
                .frame(maxWidth: .infinity)

                Button {
                    Haptics.medium()
                    if !reduceMotion {
                        withAnimation(.easeOut(duration: 0.08)) { shutterFlash = true }
                        withAnimation(.easeIn(duration: 0.25).delay(0.08)) { shutterFlash = false }
                    }
                    camera.capture()
                } label: {
                    ZStack {
                        Circle().strokeBorder(.white, lineWidth: 4).frame(width: 78, height: 78)
                        Circle().fill(.white).frame(width: 62, height: 62)
                    }
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(!camera.hasCamera || permissionDenied)
                .opacity(!camera.hasCamera || permissionDenied ? 0.4 : 1)
                .accessibilityLabel(L("Take photo"))

                Group {
                    if camera.canFlip && !permissionDenied {
                        circleButton("arrow.triangle.2.circlepath.camera", label: L("Flip camera")) {
                            camera.flip()
                        }
                    } else {
                        Color.clear.frame(width: 44, height: 44)
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .padding(.horizontal, 24)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 16)
        .padding(.bottom, 12)
    }

    private var noCamera: some View {
        VStack(spacing: 14) {
            Image(systemName: permissionDenied ? "camera.badge.ellipsis" : "camera.on.rectangle")
                .font(.system(size: 40))
                .foregroundStyle(.white.opacity(0.6))
                .accessibilityHidden(true)
            Text(L(permissionDenied
                ? "Camera access is off. Turn it on in Settings, or choose a photo from your library."
                : "No camera on this device. Choose a photo from your library instead."))
                .scaledFont(size: 15, weight: .medium)
                .foregroundStyle(.white.opacity(0.85))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            if permissionDenied, let url = URL(string: UIApplication.openSettingsURLString) {
                Link(L("Open Settings"), destination: url)
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(Self.scanBackground)
                    .padding(.horizontal, 20)
                    .frame(minHeight: 44)
                    .background(.white, in: Capsule())
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(hex: 0x14172B))
    }

    // MARK: - Live text

    private func updateLiveText() {
        let on = liveTextOn && capturedImage == nil && camera.hasCamera && !permissionDenied
        camera.setLiveText(on)
        if !on { closeLiveResult() }
    }

    /// Maps a normalized frame rect onto the aspect-filled preview.
    private static func viewRect(_ rect: CGRect, frame: CGSize, in size: CGSize) -> CGRect {
        guard frame.width > 0, frame.height > 0 else { return .zero }
        let scale = max(size.width / frame.width, size.height / frame.height)
        let width = frame.width * scale
        let height = frame.height * scale
        let x = (size.width - width) / 2
        let y = (size.height - height) / 2
        return CGRect(
            x: x + rect.minX * width,
            y: y + rect.minY * height,
            width: rect.width * width,
            height: rect.height * height
        )
    }

    /// A soft mint highlight on every line of text the camera can read. Tap one to translate it.
    private var liveTextOverlay: some View {
        GeometryReader { proxy in
            ForEach(camera.liveLines) { line in
                let rect = Self.viewRect(line.rect, frame: camera.frameSize, in: proxy.size).insetBy(dx: -5, dy: -4)
                let selected = liveResult?.source == line.text
                Button {
                    translateLive(line.text)
                } label: {
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(Self.mint.opacity(selected ? 0.30 : 0.14))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .strokeBorder(Self.mint.opacity(selected ? 1 : 0.75), lineWidth: selected ? 2 : 1.2)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .frame(width: max(rect.width, 24), height: max(rect.height, 24))
                .position(x: rect.midX, y: rect.midY)
                .accessibilityLabel(line.text)
                .accessibilityHint(L("Translate"))
            }
        }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: camera.liveLines)
    }

    /// The hint while nothing is picked, and the translation card once a line is tapped.
    private var liveTextChrome: some View {
        VStack {
            if camera.liveLines.isEmpty && liveResult == nil {
                Text(L("Point at text, then tap a highlighted line to translate it."))
                    .scaledFont(size: 13, weight: .medium)
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(.black.opacity(0.5), in: Capsule())
                    .padding(.top, 14)
                    .padding(.horizontal, 20)
                    .transition(.opacity)
                    .allowsHitTesting(false)
            }
            Spacer(minLength: 0)
            if let result = liveResult {
                liveResultCard(result)
                    .padding(12)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.25), value: liveResult)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: camera.liveLines.isEmpty)
    }

    private func liveResultCard(_ line: CameraLine) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 8) {
                Text(line.source)
                    .scaledFont(size: 13)
                    .foregroundStyle(.white.opacity(0.7))
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button {
                    Haptics.light()
                    closeLiveResult()
                } label: {
                    Image(systemName: "xmark")
                        .font(.footnote.weight(.bold))
                        .foregroundStyle(.white.opacity(0.8))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.top, -12)
                .padding(.trailing, -12)
                .accessibilityLabel(L("Close"))
            }
            if let translation = line.translation {
                Text(translation)
                    .scaledFont(size: 17, weight: .semibold)
                    .foregroundStyle(.white)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 10) {
                    if line.sourceKind == .verified {
                        Label(L("Verified by the dictionary"), systemImage: "checkmark.seal.fill")
                            .scaledFont(size: 12, weight: .semibold)
                            .foregroundStyle(Self.mint)
                    }
                    Spacer(minLength: 0)
                    Button {
                        Haptics.light()
                        UIPasteboard.general.string = translation
                        liveCopied = true
                        Task {
                            try? await Task.sleep(for: .seconds(1.5))
                            liveCopied = false
                        }
                    } label: {
                        Label(L(liveCopied ? "Copied" : "Copy"), systemImage: liveCopied ? "checkmark" : "doc.on.doc")
                            .scaledFont(size: 13, weight: .semibold)
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 44)
                            .background(.white.opacity(0.14), in: Capsule())
                    }
                    .buttonStyle(PressableButtonStyle())
                }
            } else {
                HStack(spacing: 8) {
                    ProgressView().tint(.white)
                    Text(L("Translating…"))
                        .scaledFont(size: 13)
                        .foregroundStyle(.white.opacity(0.75))
                }
                .frame(minHeight: 44)
            }
        }
        .padding(14)
        .background(Self.scanBackground.opacity(0.92), in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(.white.opacity(0.12)))
    }

    private func closeLiveResult() {
        liveTask?.cancel()
        liveTask = nil
        liveResult = nil
    }

    /// Translates one tapped line in place, without taking a photo.
    private func translateLive(_ text: String) {
        Haptics.light()
        if liveResult?.source == text, liveResult?.translation != nil { return }
        liveTask?.cancel()
        let line = CameraLine(source: text, translation: nil, sourceKind: nil)
        liveResult = line
        let zomiToEnglish = isZomiToEnglish
        let mode = self.mode
        liveTask = Task {
            @MainActor func finish(_ translation: String, _ kind: ResultSource?) {
                guard !Task.isCancelled, liveResult?.id == line.id else { return }
                liveResult?.translation = translation
                liveResult?.sourceKind = kind
            }
            if mode != .text, let hit = DictionaryData.instantTranslation(text, zomiToEnglish: zomiToEnglish) {
                finish(hit.text, .verified)
                return
            }
            if mode == .dictionary {
                finish(L("Not in the dictionary yet."), nil)
                return
            }
            var done: (String, ResultSource?)?
            for await event in TranslationService.shared.stream(
                text: text,
                sourceLanguage: zomiToEnglish ? "zomi" : "english",
                targetLanguage: zomiToEnglish ? "english" : "zomi",
                extraGlossary: [:]
            ) {
                if Task.isCancelled { return }
                switch event {
                case .done(let translated, _, _, _, let info):
                    done = (translated, info.source)
                case .failure(let message):
                    done = (Self.message(for: message), nil)
                default:
                    break
                }
            }
            finish(done?.0 ?? L("That didn't work. Please try again."), done?.1)
        }
    }

    // MARK: - Result

    private func loadLibraryPhoto(_ item: PhotosPickerItem) {
        Task {
            guard let data = try? await item.loadTransferable(type: Data.self),
                  let image = UIImage(data: data) ?? data.heicImage else {
                errorText = L("That photo couldn't be read. Try another one.")
                return
            }
            handleImage(image)
        }
    }

    private func resultView(_ image: UIImage) -> some View {
        VStack(spacing: 0) {
            topBar
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    ZStack {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFit()
                            .clipShape(.rect(cornerRadius: 16))
                        ScanFrame(locked: locked, active: isReading, reduceMotion: reduceMotion, accent: theme.colors.primary)
                            .padding(10)
                            .allowsHitTesting(false)
                    }
                    .frame(maxHeight: 280)
                    .frame(maxWidth: .infinity)

                    statusRow

                    if let errorText {
                        Text(errorText)
                            .scaledFont(size: 15, weight: .medium)
                            .foregroundStyle(Color(hex: 0xF2C14E))
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity, minHeight: 60)
                    }

                    ForEach(lines) { line in
                        if mode == .dictionary {
                            wordLine(line)
                        } else {
                            lineCard(line)
                        }
                    }

                    if !lines.isEmpty || errorText != nil {
                        bottomActions
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
    }

    @ViewBuilder
    private var statusRow: some View {
        if isReading {
            HStack(spacing: 10) {
                TypingDotsIndicator(color: Self.mint, dotSize: 8)
                Text(L("Reading the photo…"))
                    .scaledFont(size: 15)
                    .foregroundStyle(.white.opacity(0.8))
            }
            .frame(maxWidth: .infinity, minHeight: 44)
        } else if locked {
            HStack(spacing: 8) {
                Image(systemName: "checkmark.seal.fill")
                    .foregroundStyle(Self.mint)
                Text(lines.count == 1 ? L("1 line found") : String(format: L("%d lines found"), lines.count))
                    .scaledFont(size: 13, weight: .semibold)
                    .foregroundStyle(Self.mint)
                Spacer()
                Text(L(mode.label))
                    .scaledFont(size: 12, weight: .medium)
                    .foregroundStyle(.white.opacity(0.6))
            }
            .accessibilityElement(children: .combine)
        }
    }

    private var bottomActions: some View {
        VStack(spacing: 10) {
            if mode != .dictionary && lines.contains(where: { $0.translation != nil }) {
                Button {
                    Haptics.success()
                    UIPasteboard.general.string = joinedResult
                    copiedAll = true
                    Task {
                        try? await Task.sleep(for: .seconds(1.6))
                        copiedAll = false
                    }
                } label: {
                    Label(copiedAll ? L("Copied") : L("Copy all"), systemImage: copiedAll ? "checkmark" : "doc.on.doc")
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(.white.opacity(0.1), in: Capsule())
                        .overlay(Capsule().strokeBorder(.white.opacity(0.2), lineWidth: 1))
                }
                .buttonStyle(PressableButtonStyle())
                .contentTransition(.symbolEffect(.replace))
            }
            HStack(spacing: 12) {
                Button {
                    Haptics.light()
                    retake()
                } label: {
                    Text(L("Retake"))
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(.white.opacity(0.14), in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())

                Button {
                    Haptics.success()
                    onFinish?(joinedResult)
                    dismiss()
                } label: {
                    Text(L("Done"))
                        .scaledFont(size: 16, weight: .semibold)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(theme.colors.primary, in: Capsule())
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(translatingLineId != nil || isReading)
            }
        }
        .padding(.top, 6)
    }

    private var joinedResult: String {
        lines.compactMap { line -> String? in
            line.translation.map { "\(line.source) → \($0)" }
        }.joined(separator: "\n")
    }

    private func lineCard(_ line: CameraLine) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Text(line.source)
                    .scaledFont(size: 13)
                    .foregroundStyle(.white.opacity(0.6))
                    .lineLimit(3)
                Spacer()
                if translatingLineId == line.id {
                    ProgressView().tint(Self.mint)
                }
            }
            if let translation = line.translation {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(translation)
                        .scaledFont(size: 17, weight: .medium)
                        .foregroundStyle(.white)
                        .textSelection(.enabled)
                    Spacer(minLength: 0)
                    if let sourceKind = line.sourceKind {
                        SourceBadge(source: sourceKind)
                    }
                    Button {
                        Haptics.light()
                        UIPasteboard.general.string = translation
                    } label: {
                        Image(systemName: "doc.on.doc")
                            .font(.footnote)
                            .foregroundStyle(.white.opacity(0.7))
                            .frame(width: 36, height: 36)
                    }
                    .accessibilityLabel(L("Copy"))
                }
            }
        }
        .padding(12)
        .background(.white.opacity(0.07), in: .rect(cornerRadius: 14))
        .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(.white.opacity(0.14), lineWidth: 1) }
        .transition(.opacity.combined(with: .move(edge: .bottom)))
    }

    /// Dictionary mode: each word on the line is a tappable chip.
    private func wordLine(_ line: CameraLine) -> some View {
        FlowRow(spacing: 6) {
            ForEach(Array(Self.words(in: line.source).enumerated()), id: \.offset) { _, word in
                let known = Self.meanings(for: word, zomiToEnglish: isZomiToEnglish) != nil
                Button {
                    Haptics.light()
                    selectedWord = WordMeaning(word: word, meanings: Self.meanings(for: word, zomiToEnglish: isZomiToEnglish) ?? [])
                } label: {
                    Text(word)
                        .scaledFont(size: 15, weight: .medium)
                        .foregroundStyle(known ? .white : .white.opacity(0.55))
                        .padding(.horizontal, 10)
                        .frame(minHeight: 36)
                        .background(known ? Self.mint.opacity(0.16) : .white.opacity(0.06), in: .rect(cornerRadius: 10))
                        .overlay {
                            RoundedRectangle(cornerRadius: 10)
                                .strokeBorder(known ? Self.mint.opacity(0.5) : .white.opacity(0.12), lineWidth: 1)
                        }
                }
                .buttonStyle(PressableButtonStyle())
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.white.opacity(0.05), in: .rect(cornerRadius: 14))
    }

    private func wordSheet(_ word: WordMeaning) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text(word.word)
                    .scaledFont(size: 22, weight: .semibold)
                    .foregroundStyle(theme.colors.text)
                Spacer()
                if !word.meanings.isEmpty {
                    SourceBadge(source: .verified)
                }
            }
            if word.meanings.isEmpty {
                Text(L("This word isn't in the dictionary yet. Switch to Smart or Text to translate the whole line."))
                    .scaledFont(size: 15)
                    .foregroundStyle(theme.colors.textSecondary)
            } else {
                ForEach(word.meanings, id: \.self) { meaning in
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Circle().fill(theme.colors.primary).frame(width: 6, height: 6)
                        Text(meaning)
                            .scaledFont(size: 17)
                            .foregroundStyle(theme.colors.text)
                            .textSelection(.enabled)
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(theme.colors.background.ignoresSafeArea())
        .preferredColorScheme(theme.preferredColorScheme)
    }

    static func words(in line: String) -> [String] {
        line.split(whereSeparator: { $0.isWhitespace })
            .map { $0.trimmingCharacters(in: .punctuationCharacters.union(.symbols)) }
            .filter { !$0.isEmpty }
    }

    /// Verified dictionary meanings for one word, on the device.
    static func meanings(for word: String, zomiToEnglish: Bool) -> [String]? {
        if let hit = DictionaryData.instantTranslation(word, zomiToEnglish: zomiToEnglish) {
            return [hit.text] + hit.alternatives
        }
        // The other direction too: a sign can mix both languages.
        if let hit = DictionaryData.instantTranslation(word, zomiToEnglish: !zomiToEnglish) {
            return [hit.text] + hit.alternatives
        }
        return nil
    }

    // MARK: - Pipeline

    private func retake() {
        cancelTask?.cancel()
        lines = []
        errorText = nil
        capturedImage = nil
        isReading = false
        translatingLineId = nil
    }

    private func handleImage(_ image: UIImage) {
        cancelTask?.cancel()
        lines = []
        errorText = nil
        isReading = true
        capturedImage = image
        guard let jpeg = image.resizedJPEG(maxDimension: 1600) else {
            isReading = false
            errorText = L("That photo couldn't be read. Try another one.")
            return
        }
        cancelTask = Task {
            do {
                let result = try await MediaService.shared.readPhoto(
                    mimeType: "image/jpeg",
                    base64: jpeg.base64EncodedString()
                )
                guard !Task.isCancelled else { return }
                withAnimation(.easeOut(duration: 0.3)) {
                    isReading = false
                    lines = result.lines.map { CameraLine(source: $0, translation: nil, sourceKind: nil) }
                }
                if mode != .dictionary {
                    await translateLines()
                }
            } catch let error as MediaService.MediaError {
                guard !Task.isCancelled else { return }
                isReading = false
                errorText = Self.message(for: error.code)
            } catch {
                guard !Task.isCancelled else { return }
                isReading = false
                errorText = L("That didn't work. Please try again.")
            }
        }
    }

    private static func message(for code: String) -> String {
        switch code {
        case "no_text", "read_failed", "no_speech":
            return L("No text was found. Move closer and try again.")
        case "rate_limited":
            return L("You've tried a lot just now. Please wait a minute.")
        case "photo_too_large", "audio_too_large", "file_too_large":
            return L("That file is too large.")
        case "blocked":
            return L("This device can't use translation right now.")
        default:
            return L("That didn't work. Please try again.")
        }
    }

    private func translateLines() async {
        let service = TranslationService.shared
        let from = isZomiToEnglish ? "zomi" : "english"
        let to = isZomiToEnglish ? "english" : "zomi"
        for i in lines.indices {
            if Task.isCancelled { return }
            // Smart mode: words and short labels come straight from the verified dictionary.
            if mode == .smart,
               let hit = DictionaryData.instantTranslation(lines[i].source, zomiToEnglish: isZomiToEnglish) {
                withAnimation(.easeOut(duration: 0.2)) {
                    lines[i].translation = hit.text
                    lines[i].sourceKind = .verified
                }
                continue
            }
            translatingLineId = lines[i].id
            var finished: (text: String, source: ResultSource)? = nil
            for await event in service.stream(
                text: lines[i].source,
                sourceLanguage: from,
                targetLanguage: to,
                extraGlossary: [:]
            ) {
                if Task.isCancelled { return }
                switch event {
                case .done(let text, _, _, _, let info):
                    finished = (text, info.source)
                case .failure(let message):
                    finished = (Self.message(for: message), .ai)
                default:
                    break
                }
            }
            if Task.isCancelled { return }
            withAnimation(.easeOut(duration: 0.2)) {
                lines[i].translation = finished?.text
                lines[i].sourceKind = finished?.source
            }
        }
        translatingLineId = nil
    }
}

// MARK: - Scan frame

/// Corner brackets with a laser line. The laser sweeps while reading, then
/// stops and turns mint once text is locked in. Reduce Motion pulses instead.
struct ScanFrame: View {
    let locked: Bool
    let active: Bool
    let reduceMotion: Bool
    let accent: Color

    var body: some View {
        let color = locked ? CameraTranslateView.mint : accent
        GeometryReader { proxy in
            let size = proxy.size
            ZStack {
                Brackets()
                    .stroke(color, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                    .shadow(color: color.opacity(0.45), radius: 6)

                if locked {
                    laser(color: color, width: size.width)
                        .position(x: size.width / 2, y: size.height / 2)
                        .transition(.opacity)
                } else if active {
                    if reduceMotion {
                        PulsingLaser(color: color, width: size.width)
                            .position(x: size.width / 2, y: size.height / 2)
                    } else {
                        TimelineView(.animation) { context in
                            let t = context.date.timeIntervalSinceReferenceDate
                            let phase = (sin(t * 2.2) + 1) / 2
                            laser(color: color, width: size.width)
                                .position(x: size.width / 2, y: 14 + phase * (size.height - 28))
                        }
                    }
                }
            }
            .animation(.easeOut(duration: 0.3), value: locked)
        }
        .accessibilityHidden(true)
    }

    private func laser(color: Color, width: CGFloat) -> some View {
        ZStack {
            Capsule()
                .fill(color.opacity(0.25))
                .frame(width: width - 24, height: 14)
                .blur(radius: 6)
            Capsule()
                .fill(LinearGradient(colors: [color.opacity(0), color, color.opacity(0)], startPoint: .leading, endPoint: .trailing))
                .frame(width: width - 24, height: 2.5)
        }
    }
}

private struct PulsingLaser: View {
    let color: Color
    let width: CGFloat
    @State private var on = false

    var body: some View {
        Capsule()
            .fill(color)
            .frame(width: width - 24, height: 2.5)
            .opacity(on ? 1 : 0.35)
            .onAppear {
                withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { on = true }
            }
    }
}

/// Four rounded corner brackets.
private struct Brackets: Shape {
    func path(in rect: CGRect) -> Path {
        let arm = min(rect.width, rect.height) * 0.14
        let r: CGFloat = 14
        var p = Path()
        // Top left
        p.move(to: CGPoint(x: rect.minX, y: rect.minY + arm))
        p.addLine(to: CGPoint(x: rect.minX, y: rect.minY + r))
        p.addQuadCurve(to: CGPoint(x: rect.minX + r, y: rect.minY), control: CGPoint(x: rect.minX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.minX + arm, y: rect.minY))
        // Top right
        p.move(to: CGPoint(x: rect.maxX - arm, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX - r, y: rect.minY))
        p.addQuadCurve(to: CGPoint(x: rect.maxX, y: rect.minY + r), control: CGPoint(x: rect.maxX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY + arm))
        // Bottom right
        p.move(to: CGPoint(x: rect.maxX, y: rect.maxY - arm))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - r))
        p.addQuadCurve(to: CGPoint(x: rect.maxX - r, y: rect.maxY), control: CGPoint(x: rect.maxX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.maxX - arm, y: rect.maxY))
        // Bottom left
        p.move(to: CGPoint(x: rect.minX + arm, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.minX + r, y: rect.maxY))
        p.addQuadCurve(to: CGPoint(x: rect.minX, y: rect.maxY - r), control: CGPoint(x: rect.minX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY - arm))
        return p
    }
}

// MARK: - Camera plumbing

/// The real AVFoundation pipeline: a live preview and one photo per shutter
/// tap, fed to the service for reading.
@MainActor
@Observable
final class CameraController {
    private(set) var hasCamera = true
    private(set) var accessDenied = false
    private(set) var session = AVCaptureSession()
    private(set) var hasFlash = false
    private(set) var canFlip = false
    var flashOn = false

    private let output = AVCapturePhotoOutput()
    private var configured = false
    private var input: AVCaptureDeviceInput?
    private var position: AVCaptureDevice.Position = .back

    /// Live text: lines found in the current frame, and that frame's size in pixels.
    private(set) var liveLines: [LiveTextLine] = []
    private(set) var frameSize: CGSize = .zero
    private let liveText = LiveTextReader()
    private var liveTextWanted = false

    init() {
        liveText.onLines = { [weak self] lines, size in
            Task { @MainActor [weak self] in
                self?.applyLiveLines(lines, size: size)
            }
        }
    }

    private func applyLiveLines(_ lines: [LiveTextLine], size: CGSize) {
        guard liveTextWanted else { return }
        if frameSize != size { frameSize = size }
        if liveLines != lines { liveLines = lines }
    }

    /// Turns frame reading on or off (off while a photo is shown or the switch is off).
    func setLiveText(_ on: Bool) {
        liveTextWanted = on
        liveText.isEnabled = on
        if !on, !liveLines.isEmpty { liveLines = [] }
    }

    /// Upright, unmirrored-to-the-eye frames so the boxes line up with the preview.
    private func orientLiveText() {
        guard let connection = liveText.output.connection(with: .video) else { return }
        if connection.isVideoRotationAngleSupported(90) {
            connection.videoRotationAngle = 90
        }
        if connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = position == .front
        }
    }

    func start(onReady: @escaping (Bool) -> Void) {
        Task {
            let status = AVCaptureDevice.authorizationStatus(for: .video)
            if status == .denied || status == .restricted {
                hasCamera = false
                accessDenied = true
                onReady(false)
                return
            }
            if status == .notDetermined {
                let granted = await AVCaptureDevice.requestAccess(for: .video)
                guard granted else {
                    hasCamera = false
                    accessDenied = true
                    onReady(false)
                    return
                }
            }
            let ready = configureIfNeeded()
            hasCamera = ready
            onReady(ready)
            if ready {
                let queue = DispatchQueue(label: "zomi.camera.session")
                let session = self.session
                queue.async {
                    if !session.isRunning {
                        session.startRunning()
                    }
                }
            }
        }
    }

    func stop() {
        let queue = DispatchQueue(label: "zomi.camera.stop")
        let session = self.session
        queue.async {
            if session.isRunning {
                session.stopRunning()
            }
        }
    }

    private func device(for position: AVCaptureDevice.Position) -> AVCaptureDevice? {
        let discovery = AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInWideAngleCamera, .external],
            mediaType: .video,
            position: position
        )
        return discovery.devices.first
            ?? AVCaptureDevice.DiscoverySession(deviceTypes: [.external], mediaType: .video, position: .unspecified).devices.first
    }

    private func configureIfNeeded() -> Bool {
        guard !configured else { return true }
        guard let device = device(for: position) else { return false }
        do {
            let input = try AVCaptureDeviceInput(device: device)
            session.beginConfiguration()
            session.sessionPreset = .photo
            if session.canAddInput(input) { session.addInput(input) }
            if session.canAddOutput(output) { session.addOutput(output) }
            if session.canAddOutput(liveText.output) { session.addOutput(liveText.output) }
            session.commitConfiguration()
            self.input = input
            configured = true
            orientLiveText()
            hasFlash = device.hasFlash
            canFlip = AVCaptureDevice.DiscoverySession(
                deviceTypes: [.builtInWideAngleCamera],
                mediaType: .video,
                position: .front
            ).devices.first != nil && device.position == .back
            return true
        } catch {
            return false
        }
    }

    /// Switches between the back and front cameras.
    func flip() {
        guard configured, let current = input else { return }
        let next: AVCaptureDevice.Position = position == .back ? .front : .back
        guard let device = AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInWideAngleCamera],
            mediaType: .video,
            position: next
        ).devices.first,
              let newInput = try? AVCaptureDeviceInput(device: device) else { return }
        session.beginConfiguration()
        session.removeInput(current)
        if session.canAddInput(newInput) {
            session.addInput(newInput)
            input = newInput
            position = next
            hasFlash = device.hasFlash
        } else {
            session.addInput(current)
        }
        session.commitConfiguration()
        orientLiveText()
        liveLines = []
        canFlip = true
    }

    func capture() {
        guard configured else { return }
        let settings = AVCapturePhotoSettings()
        if flashOn && hasFlash && output.supportedFlashModes.contains(.on) {
            settings.flashMode = .on
        }
        let delegate = PhotoCaptureDelegate { [weak self] image in
            Task { @MainActor in
                self?.onPhoto?(image)
                self?.pendingDelegate = nil
            }
        }
        self.pendingDelegate = delegate
        output.capturePhoto(with: settings, delegate: delegate)
    }

    /// Set by the view: the photo from each shutter tap.
    var onPhoto: ((UIImage?) -> Void)?
    private var pendingDelegate: PhotoCaptureDelegate?
}

/// AVCapturePhotoOutput delegate that hands back one UIImage.
final class PhotoCaptureDelegate: NSObject, AVCapturePhotoCaptureDelegate {
    private let handler: (UIImage?) -> Void

    init(handler: @escaping (UIImage?) -> Void) {
        self.handler = handler
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        if error == nil, let data = photo.fileDataRepresentation() {
            handler(UIImage(data: data))
        } else {
            handler(nil)
        }
    }
}

/// A live camera preview layer.
struct CameraPreview: UIViewRepresentable {
    let session: AVCaptureSession

    final class PreviewView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }

    func makeUIView(context: Context) -> PreviewView {
        let view = PreviewView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ uiView: PreviewView, context: Context) {}
}

// MARK: - Image helpers

extension UIImage {
    /// Downscales (when needed) and re-encodes as JPEG for the upload.
    func resizedJPEG(maxDimension: CGFloat, quality: CGFloat = 0.82) -> Data? {
        let longest = max(size.width, size.height)
        var target = self
        if longest > maxDimension {
            let scale = maxDimension / longest
            let newSize = CGSize(width: size.width * scale, height: size.height * scale)
            let renderer = UIGraphicsImageRenderer(size: newSize)
            target = renderer.image { _ in draw(in: CGRect(origin: .zero, size: newSize)) }
        }
        return target.jpegData(compressionQuality: quality)
    }
}

extension Data {
    /// Some library photos arrive as HEIC; re-encode through UIImage.
    var heicImage: UIImage? {
        UIImage(data: self)
    }
}
