import AVFoundation
import Speech
import SwiftUI

/// Listens and turns speech into text.
///
/// English is recognised on the phone itself (Apple's speech recogniser, no
/// upload). Zomi is not a language the phone can recognise, so a recording of
/// up to a minute goes to the Zomi translation service for transcription —
/// labelled "Beta" everywhere it appears.
@MainActor
@Observable
final class SpeechRecorder {
    enum Kind {
        case english
        case zomiBeta

        var languageCode: String { self == .english ? "english" : "zomi" }
    }

    enum State: Equatable {
        case idle
        case listening
        /// Finishing up: waiting for the recogniser, or sending the recording.
        case processing
        case failed(String)
    }

    private(set) var state: State = .idle
    /// What has been heard so far.
    private(set) var transcript = ""
    /// Microphone level, 0…1, for the level meter.
    private(set) var level: Double = 0

    /// Called once with the finished text.
    var onFinal: ((String) -> Void)?

    private var engine: AVAudioEngine?
    private var recognizer: SFSpeechRecognizer?
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var recorder: AVAudioRecorder?
    private var meterTask: Task<Void, Never>?
    private var recordURL: URL?
    private var kind: Kind = .english

    private static func setSession(_ recording: Bool) {
        let session = AVAudioSession.sharedInstance()
        do {
            if recording {
                try session.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers])
                try session.setActive(true, options: .notifyOthersOnDeactivation)
            } else {
                try session.setActive(false, options: .notifyOthersOnDeactivation)
            }
        } catch {
            // Session errors surface as recognition failures below.
        }
    }

    /// Asks for the permissions and starts listening. `denied` is true when
    /// the user has turned the permission off in Settings.
    func start(kind: Kind) async -> Bool {
        self.kind = kind
        transcript = ""
        level = 0

        let micGranted = await withCheckedContinuation { continuation in
            if #available(iOS 17.0, *) {
                AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
            } else {
                AVAudioSession.sharedInstance().requestRecordPermission { continuation.resume(returning: $0) }
            }
        }
        guard micGranted else {
            state = .failed("mic_denied")
            return false
        }

        switch kind {
        case .english:
            let speechGranted = await withCheckedContinuation { continuation in
                SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
            }
            guard speechGranted else {
                state = .failed("speech_denied")
                return false
            }
            return startEnglish()
        case .zomiBeta:
            return startZomiRecording()
        }
    }

    /// Stops and finishes: the final text arrives through `onFinal`.
    func stop() {
        guard state == .listening else { return }
        state = .processing
        switch kind {
        case .english:
            // The recogniser's final result finishes on its own.
            recognitionRequest?.endAudio()
            engine?.inputNode.removeTap(onBus: 0)
            engine?.stop()
            // If no final result arrives, use what was heard so far.
            Task {
                try? await Task.sleep(for: .seconds(3))
                if self.state == .processing {
                    self.finishEnglish()
                }
            }
        case .zomiBeta:
            recorder?.stop()
            meterTask?.cancel()
            meterTask = nil
            Task { await finishZomiRecording() }
        }
    }

    func cancel() {
        recognitionTask?.finish()
        recognitionTask = nil
        recognitionRequest = nil
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
        recorder?.stop()
        recorder = nil
        meterTask?.cancel()
        meterTask = nil
        if let recordURL {
            try? FileManager.default.removeItem(at: recordURL)
        }
        recordURL = nil
        Self.setSession(false)
        state = .idle
        transcript = ""
    }

    // MARK: - English (on-device)

    private func startEnglish() -> Bool {
        let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US")) ?? SFSpeechRecognizer()
        guard let recognizer, recognizer.isAvailable else {
            state = .failed("no_speech")
            return false
        }
        self.recognizer = recognizer

        let engine = AVAudioEngine()
        self.engine = engine
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition {
            // Recognised on the phone itself: nothing is uploaded.
            request.requiresOnDeviceRecognition = true
        }
        self.recognitionRequest = request

        let task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor in
                guard let self else { return }
                if let result {
                    self.transcript = result.bestTranscription.formattedString
                    if result.isFinal {
                        self.finishEnglish()
                    }
                } else if error != nil, self.state == .processing || self.state == .listening {
                    self.state = .failed("no_speech")
                    self.cleanupEnglish()
                }
            }
        }
        recognitionTask = task

        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
            self?.recognitionRequest?.append(buffer)
            let level = Self.rmsLevel(buffer)
            Task { @MainActor in
                self?.level = level
            }
        }
        engine.prepare()
        do {
            try engine.start()
            Self.setSession(true)
            state = .listening
            return true
        } catch {
            state = .failed("no_speech")
            return false
        }
    }

    private func finishEnglish() {
        let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        cleanupEnglish()
        state = .idle
        if !text.isEmpty {
            onFinal?(text)
        }
    }

    private func cleanupEnglish() {
        recognitionTask?.finish()
        recognitionTask = nil
        recognitionRequest = nil
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
        Self.setSession(false)
    }

    private static func rmsLevel(_ buffer: AVAudioPCMBuffer) -> Double {
        guard let channel = buffer.floatChannelData?[0] else { return 0 }
        let frames = Int(buffer.frameLength)
        guard frames > 0 else { return 0 }
        var sum: Float = 0
        for i in 0..<frames {
            sum += channel[i] * channel[i]
        }
        let rms = sqrt(sum / Float(frames))
        // Rough dB scale: -50 dB floor to 0 dB ceiling.
        let db = 20 * log10(max(rms, 1e-5))
        return Double(min(max((db + 50) / 50, 0), 1))
    }

    // MARK: - Zomi (Beta: recorded, then transcribed by the service)

    private func startZomiRecording() -> Bool {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("zomi-voice-\(UUID().uuidString).m4a")
        recordURL = url
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: 16_000,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
        ]
        let recorder = try? AVAudioRecorder(url: url, settings: settings)
        guard let recorder else {
            state = .failed("no_speech")
            return false
        }
        recorder.isMeteringEnabled = true
        self.recorder = recorder
        guard recorder.record() else {
            state = .failed("no_speech")
            return false
        }
        Self.setSession(true)
        state = .listening
        // A minute is the most the transcription service accepts.
        meterTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                guard let recorder = self.recorder else { return }
                recorder.updateMeters()
                let db = recorder.averagePower(forChannel: 0)
                self.level = Double(min(max((db + 50) / 50, 0), 1))
                if recorder.currentTime >= 58 {
                    self.stop()
                    return
                }
                try? await Task.sleep(nanoseconds: 80_000_000)
            }
        }
        return true
    }

    private func finishZomiRecording() async {
        guard let url = recordURL else {
            state = .failed("no_speech")
            return
        }
        defer {
            try? FileManager.default.removeItem(at: url)
            recordURL = nil
            Self.setSession(false)
        }
        let data = (try? Data(contentsOf: url)) ?? Data()
        guard !data.isEmpty else {
            state = .failed("no_speech")
            return
        }
        do {
            let text = try await MediaService.shared.transcribe(
                mimeType: "audio/m4a",
                base64: data.base64EncodedString(),
                language: "zomi"
            ).trimmingCharacters(in: .whitespacesAndNewlines)
            state = .idle
            if !text.isEmpty {
                onFinal?(text)
            }
        } catch let error as MediaService.MediaError {
            state = .failed(error.code)
        } catch {
            state = .failed("no_speech")
        }
    }
}
