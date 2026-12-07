@preconcurrency import AVFoundation
import PhotosUI
import SwiftUI

/// Point at a sign, letter or notice: each line is read from the photo and
/// translated, one line at a time. Photos from the library work too.
struct CameraTranslateView: View {
    /// The translator's current direction when the screen opens.
    let isZomiToEnglishInitially: Bool
    /// Called with the full translated text when the person taps Done.
    let onFinish: ((String) -> Void)?

    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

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

    struct CameraLine: Identifiable, Equatable {
        let id = UUID()
        let source: String
        var translation: String?
        var sourceKind: ResultSource?
    }

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let image = capturedImage {
                translatedView(image)
            } else {
                viewfinder
            }
        }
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
                permissionDenied = !ready
            })
        }
        .onDisappear {
            cancelTask?.cancel()
            camera.stop()
        }
        .photosPicker(isPresented: $showPicker, selection: Binding(
            get: { nil },
            set: { item in
                if let item { loadLibraryPhoto(item) }
            }
        ), matching: .images)
    }

    // MARK: - Viewfinder

    private var viewfinder: some View {
        VStack(spacing: 0) {
            topBar
            if permissionDenied || !camera.hasCamera {
                noCamera
            } else {
                CameraPreview(session: camera.session)
                    .ignoresSafeArea()
            }
            shutterBar
        }
        .preferredColorScheme(.dark)
    }

    private var topBar: some View {
        HStack(spacing: 12) {
            Button {
                Haptics.light()
                dismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(.white.opacity(0.15), in: Circle())
            }
            .accessibilityLabel(L("Close"))

            directionPicker

            Spacer()

            Button {
                Haptics.light()
                showPicker = true
            } label: {
                Image(systemName: "photo.on.rectangle")
                    .font(.body)
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(.white.opacity(0.15), in: Circle())
            }
            .accessibilityLabel(L("Choose a photo"))
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    private var directionPicker: some View {
        HStack(spacing: 0) {
            pill("Zomi", selected: isZomiToEnglish, action: { isZomiToEnglish = true })
            Image(systemName: "arrow.right")
                .font(.caption.weight(.bold))
                .foregroundStyle(.white.opacity(0.7))
            pill("English", selected: !isZomiToEnglish, action: { isZomiToEnglish = false })
        }
        .background(.white.opacity(0.15), in: Capsule())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(L("Swap languages"))
    }

    private func pill(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.light()
            action()
        } label: {
            Text(title)
                .scaledFont(size: 13, weight: selected ? .semibold : .regular)
                .foregroundStyle(selected ? Color(hex: 0x0B1020) : .white)
                .padding(.horizontal, 12)
                .frame(minHeight: 36)
                .background(selected ? AnyShapeStyle(Color(hex: 0x00F0FF)) : AnyShapeStyle(.clear), in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private var shutterBar: some View {
        VStack(spacing: 10) {
            if camera.hasCamera && !permissionDenied {
                Text(L("Hold the page flat and fill the frame."))
                    .scaledFont(size: 13)
                    .foregroundStyle(.white.opacity(0.75))
            }
            Button {
                Haptics.medium()
                camera.capture()
            } label: {
                ZStack {
                    Circle().strokeBorder(.white, lineWidth: 4).frame(width: 76, height: 76)
                    Circle().fill(.white).frame(width: 60, height: 60)
                }
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(!camera.hasCamera || permissionDenied)
            .accessibilityLabel(L("Take photo"))
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 20)
        .background(.black.opacity(0.55))
    }

    private var noCamera: some View {
        VStack(spacing: 14) {
            Image(systemName: permissionDenied ? "camera.badge.ellipsis" : "camera.on.rectangle")
                .font(.system(size: 40))
                .foregroundStyle(.white.opacity(0.6))
            Text(L(permissionDenied
                ? "Camera access is off. Turn it on in Settings, or choose a photo from your library."
                : "No camera on this device. Choose a photo from your library instead."))
                .scaledFont(size: 15, weight: .medium)
                .foregroundStyle(.white.opacity(0.85))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(hex: 0x14172B))
    }

    // MARK: - Reading and translating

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

    private func translatedView(_ image: UIImage) -> some View {
        VStack(spacing: 0) {
            topBar
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFit()
                        .frame(maxHeight: 260)
                        .clipShape(.rect(cornerRadius: 14))
                        .frame(maxWidth: .infinity)
                        .opacity(0.9)

                    if isReading && lines.isEmpty {
                        HStack(spacing: 10) {
                            TypingDotsIndicator(color: Color(hex: 0x00F0FF), dotSize: 8)
                            Text(L("Reading the photo…"))
                                .scaledFont(size: 15)
                                .foregroundStyle(.white.opacity(0.8))
                        }
                        .frame(maxWidth: .infinity, minHeight: 80)
                    } else if let errorText {
                        Text(errorText)
                            .scaledFont(size: 15, weight: .medium)
                            .foregroundStyle(Color(hex: 0xFFD000))
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity, minHeight: 60)
                    }

                    ForEach(lines) { line in
                        lineCard(line)
                    }

                    if !lines.isEmpty && translatingLineId == nil && !isReading && errorText == nil {
                        Text(L("Exports show which parts are verified and which are AI."))
                            .scaledFont(size: 12)
                            .foregroundStyle(.white.opacity(0.55))
                            .frame(maxWidth: .infinity)
                    }

                    if !lines.isEmpty || errorText != nil {
                        bottomActions
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
            .scrollIndicators(.hidden)
        }
        .background(Color(hex: 0x14172B).ignoresSafeArea())
        .preferredColorScheme(.dark)
    }

    private var bottomActions: some View {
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
                onFinish?(
                    lines.compactMap { line -> String? in
                        line.translation.map { "\(line.source) → \($0)" }
                    }.joined(separator: "\n")
                )
                dismiss()
            } label: {
                Text(L("Done"))
                    .scaledFont(size: 16, weight: .semibold)
                    .foregroundStyle(Color(hex: 0x0B1020))
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(Color(hex: 0x00F0FF), in: Capsule())
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(translatingLineId != nil || isReading)
        }
        .padding(.top, 6)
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
                    ProgressView().tint(Color(hex: 0x00F0FF))
                }
            }
            if let translation = line.translation {
                HStack(spacing: 8) {
                    Text(translation)
                        .scaledFont(size: 17, weight: .medium)
                        .foregroundStyle(.white)
                        .textSelection(.enabled)
                    if let sourceKind = line.sourceKind {
                        SourceBadge(source: sourceKind)
                    }
                    Spacer()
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
            } else {
                Text(L("Tap to see the meaning"))
                    .scaledFont(size: 13)
                    .foregroundStyle(.white.opacity(0.5))
            }
        }
        .padding(12)
        .background(.white.opacity(0.08), in: .rect(cornerRadius: 14))
        .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(.white.opacity(0.18), lineWidth: 1) }
    }

    // MARK: - Pipeline

    private func retake() {
        cancelTask?.cancel()
        lines = []
        errorText = nil
        capturedImage = nil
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
                isReading = false
                lines = result.lines.map { CameraLine(source: $0, translation: nil, sourceKind: nil) }
                await translateLines()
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
            lines[i].translation = finished?.text
            lines[i].sourceKind = finished?.source
        }
        translatingLineId = nil
    }
}

// MARK: - Camera plumbing

/// The real AVFoundation pipeline: a live preview and one photo per shutter
/// tap, fed to the service for reading.
@MainActor
@Observable
final class CameraController {
    private(set) var hasCamera = true
    private(set) var session = AVCaptureSession()

    private let output = AVCapturePhotoOutput()
    private var configured = false

    func start(onReady: @escaping (Bool) -> Void) {
        Task {
            let status = AVCaptureDevice.authorizationStatus(for: .video)
            if status == .denied || status == .restricted {
                hasCamera = false
                onReady(false)
                return
            }
            if status == .notDetermined {
                let granted = await AVCaptureDevice.requestAccess(for: .video)
                guard granted else {
                    hasCamera = false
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

    private func configureIfNeeded() -> Bool {
        guard !configured else { return true }
        let discovery = AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInWideAngleCamera, .external],
            mediaType: .video,
            position: .back
        )
        guard let device = discovery.devices.first else { return false }
        do {
            let input = try AVCaptureDeviceInput(device: device)
            session.beginConfiguration()
            session.sessionPreset = .photo
            if session.canAddInput(input) { session.addInput(input) }
            if session.canAddOutput(output) { session.addOutput(output) }
            session.commitConfiguration()
            configured = true
            return true
        } catch {
            return false
        }
    }

    func capture() {
        guard configured else { return }
        let settings = AVCapturePhotoSettings()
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
