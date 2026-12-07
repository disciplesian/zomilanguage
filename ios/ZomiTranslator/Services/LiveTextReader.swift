@preconcurrency import AVFoundation
import Vision

/// One line of text found in the live camera frame.
nonisolated struct LiveTextLine: Identifiable, Equatable, Sendable {
    /// The text plus its repeat index, so equal lines stay distinct and stable.
    let id: String
    let text: String
    /// Normalized rect in the upright frame, origin top-left.
    let rect: CGRect
}

/// Reads text from camera frames on the phone with Apple's Vision, a couple of
/// times a second, so the viewfinder can highlight it before any photo is taken.
/// Nothing is uploaded: only a line the person taps is sent for translation.
nonisolated final class LiveTextReader: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
    let output = AVCaptureVideoDataOutput()
    private let queue = DispatchQueue(label: "zomi.camera.livetext", qos: .userInitiated)
    private let lock = NSLock()
    private var enabledFlag = false
    /// Only touched on `queue`.
    private var lastRun: CFAbsoluteTime = 0

    /// Called on a background queue with the lines and the frame size in pixels.
    var onLines: (@Sendable ([LiveTextLine], CGSize) -> Void)?

    override init() {
        super.init()
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange,
        ]
        output.setSampleBufferDelegate(self, queue: queue)
    }

    var isEnabled: Bool {
        get { lock.withLock { enabledFlag } }
        set { lock.withLock { enabledFlag = newValue } }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard isEnabled else { return }
        let now = CFAbsoluteTimeGetCurrent()
        // About two reads a second keeps the phone cool and the highlights steady.
        guard now - lastRun > 0.45, let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lastRun = now

        let size = CGSize(width: CVPixelBufferGetWidth(pixels), height: CVPixelBufferGetHeight(pixels))
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .fast
        // Zomi is not a Vision language: no autocorrect towards English words.
        request.usesLanguageCorrection = false
        request.minimumTextHeight = 0.018
        let handler = VNImageRequestHandler(cvPixelBuffer: pixels, orientation: .up)
        do {
            try handler.perform([request])
        } catch {
            return
        }

        var repeats: [String: Int] = [:]
        let lines: [LiveTextLine] = (request.results ?? []).prefix(30).compactMap { observation in
            guard let candidate = observation.topCandidates(1).first, candidate.confidence > 0.3 else { return nil }
            let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
            guard text.count >= 2, text.contains(where: \.isLetter) else { return nil }
            let box = observation.boundingBox
            let index = repeats[text, default: 0]
            repeats[text] = index + 1
            return LiveTextLine(
                id: "\(text)#\(index)",
                text: text,
                rect: CGRect(x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height)
            )
        }
        guard isEnabled else { return }
        onLines?(lines, size)
    }
}
