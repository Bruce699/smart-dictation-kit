import Foundation
import Speech
import AVFoundation
import AppKit
import Darwin
func argument(_ flag: String) -> String? { guard let i = CommandLine.arguments.firstIndex(of: flag), i+1 < CommandLine.arguments.count else { return nil }; return CommandLine.arguments[i+1] }
let eventFile = argument("--events").flatMap { FileHandle(forWritingAtPath: $0) }
func emit(_ value: [String: Any]) {
 if let data = try? JSONSerialization.data(withJSONObject: value), let text = String(data: data, encoding: .utf8) { if let eventFile { eventFile.seekToEndOfFile(); eventFile.write(Data((text+"\n").utf8)) } else { print(text); fflush(stdout) } }
}
let locale = CommandLine.arguments.dropFirst().first ?? Locale.current.identifier
let recognizer = SFSpeechRecognizer(locale: Locale(identifier: locale))
let preferSpeechAnalyzer = !CommandLine.arguments.contains("--legacy") &&
 (CommandLine.arguments.contains("--speech-analyzer") || recognizer?.supportsOnDeviceRecognition != true)
// Boost quiet input before recognition without gating or clipping audio.
final class QuietInputGain {
 var gain: Float = 1
 func process(_ buffer: AVAudioPCMBuffer) -> Float {
  guard let channels = buffer.floatChannelData, buffer.frameLength > 0 else { return 0 }
  let frames = Int(buffer.frameLength), channelCount = Int(buffer.format.channelCount)
  var total: Float = 0, peak: Float = 0
  for channel in 0..<channelCount {
   for frame in 0..<frames {
    let sample = channels[channel][frame]
    total += sample * sample; peak = max(peak, abs(sample))
   }
  }
  let rms = sqrt(total / Float(frames * channelCount))
  let target = min(4, max(1, 0.025 / max(rms, 0.0001)))
  gain += (target - gain) * (target < gain ? 0.6 : 0.15)
  let applied = min(gain, max(1, 0.9 / max(peak, 0.0001)))
  for channel in 0..<channelCount {
   for frame in 0..<frames { channels[channel][frame] *= applied }
  }
  // Keep the visual meter tied to the original dynamics, not the gain boost.
  return min(1, rms * 8)
 }
}

#if ENABLE_SPEECH_ANALYZER
@available(macOS 26.0, *)
final class TimedSpeechAnalyzer {
 struct Word {
  let text: String
  let start: Double
  let end: Double
  var event: [String: Any] { ["text":text, "start":start, "end":end] }
 }

 private let module: SpeechTranscriber
 private let analyzer: SpeechAnalyzer
 private let format: AVAudioFormat
 private let stream = AsyncStream<AnalyzerInput>.makeStream()
 // Conversion is confined to the serial capture queue.
 private var converter: AVAudioConverter?
 private var committed: [Word] = []
 private var provisional: [Word] = []

 private init(module: SpeechTranscriber, analyzer: SpeechAnalyzer, format: AVAudioFormat) {
  self.module = module
  self.analyzer = analyzer
  self.format = format
 }

 static func prepare(locale: Locale) async throws -> TimedSpeechAnalyzer? {
  guard SpeechTranscriber.isAvailable,
        let supported = await SpeechTranscriber.supportedLocale(equivalentTo: locale) else { return nil }
  let module = SpeechTranscriber(locale: supported, preset: .timeIndexedProgressiveTranscription)
  if let installation = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
   try await installation.downloadAndInstall()
  }
  guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else { return nil }
  let analyzer = SpeechAnalyzer(modules: [module])
  try await analyzer.prepareToAnalyze(in: format)
  return TimedSpeechAnalyzer(module: module, analyzer: analyzer, format: format)
 }

 func append(_ input: AVAudioPCMBuffer) throws {
  if input.format == format {
   stream.continuation.yield(AnalyzerInput(buffer: input))
   return
  }
  if converter?.inputFormat != input.format {
   converter = AVAudioConverter(from: input.format, to: format)
   converter?.primeMethod = .none
  }
  let capacity = AVAudioFrameCount(ceil(Double(input.frameLength) * format.sampleRate / input.format.sampleRate)) + 32
  guard let converter, let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
   throw NSError(domain:"LiveAnnotationSpeech",code:1,userInfo:[NSLocalizedDescriptionKey:"Could not convert the microphone audio."])
  }
  var consumed = false
  var error: NSError?
  let status = converter.convert(to: output, error: &error) { _, state in
   state.pointee = consumed ? .noDataNow : .haveData
   guard !consumed else { return nil }
   consumed = true
   return input
  }
  if status == .error {
   throw error ?? NSError(domain:"LiveAnnotationSpeech",code:1,userInfo:[NSLocalizedDescriptionKey:"Could not convert the microphone audio."])
  }
  if output.frameLength > 0 { stream.continuation.yield(AnalyzerInput(buffer: output)) }
 }

 func stopInput() { stream.continuation.finish() }

 @MainActor
 func transcribe(update: @escaping ([[String: Any]], Bool) -> Void) async throws {
  let results = Task { @MainActor in
   do {
    for try await result in self.module.results {
     let words = self.words(in: result)
     if result.isFinal {
      // A revised final result can start later than its volatile predecessor.
      self.provisional.removeAll { $0.start < result.range.end.seconds }
      self.committed.append(contentsOf: words)
     } else {
      self.provisional = words.filter { $0.start >= (self.committed.last?.end ?? 0) }
     }
     update((self.committed + self.provisional).map(\.event), result.isFinal && self.provisional.isEmpty)
    }
   } catch {
    self.stopInput()
    throw error
   }
  }
  do {
   if let lastSample = try await analyzer.analyzeSequence(stream.stream) {
    try await analyzer.finalizeAndFinish(through: lastSample)
   } else {
    await analyzer.cancelAndFinishNow()
   }
   try await results.value
  } catch {
   results.cancel()
   await analyzer.cancelAndFinishNow()
   throw error
  }
 }

 private func words(in result: SpeechTranscriber.Result) -> [Word] {
  result.text.runs.flatMap { run -> [Word] in
   let text = String(result.text[run.range].characters)
   let tokens = text.split(whereSeparator: \.isWhitespace)
   let range = run.audioTimeRange ?? result.range
   let start = range.start.seconds
   let end = range.end.seconds
   guard !tokens.isEmpty, start.isFinite, end.isFinite, end >= start else { return [] }
   let step = (end - start) / Double(tokens.count)
   return tokens.enumerated().map { i, token in
    Word(text:String(token), start:start + Double(i) * step, end:start + Double(i + 1) * step)
   }
  }
 }
}
#endif

final class Dictation: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate {
 let inputGain = QuietInputGain()
 let capture = AVCaptureSession()
 let captureQueue = DispatchQueue(label: "live-annotation.capture")
 let audioQueue = DispatchQueue(label: "live-annotation.audio")
 var microphoneName = "microphone"
 var receivedAudio = false
 var receivedSpeech = false
 var reportedError = false
 var finishing = false
 var captureObserver: NSObjectProtocol?
 let requestLock = NSLock()
 var request: SFSpeechAudioBufferRecognitionRequest?
 var task: SFSpeechRecognitionTask?
 var started = Date()
 var completed: [[String: Any]] = []
 var partial: [[String: Any]] = []
 var stopping = false
 var generation = 0
 var lastLevel = Date.distantPast
 var fileTimer: Timer?
 var analyzerAppend: ((AVAudioPCMBuffer) throws -> Void)?
 var analyzerStop: (() -> Void)?
 var fallbackReason: String?
 func fail(_ message: String) { guard !finishing else { return }; reportedError = true; emit(["type":"error", "message":message]); finish() }
 @MainActor
 func prepareRecognition() async -> Bool {
#if ENABLE_SPEECH_ANALYZER
  if #available(macOS 26.0, *), preferSpeechAnalyzer {
   emit(["type":"permission", "message":"Preparing on-device transcription…"])
   do {
    if let engine = try await TimedSpeechAnalyzer.prepare(locale: Locale(identifier: locale)) {
     guard !stopping, !finishing else { return false }
     analyzerAppend = engine.append
     analyzerStop = engine.stopInput
     emit(["type":"engine", "name":"apple-speech-analyzer"])
     Task { @MainActor in
      do {
       try await engine.transcribe { words, final in
        guard !self.finishing, !words.isEmpty else { return }
        self.receivedSpeech = true
        emit(["type":"recognition", "task":1, "at":Date().timeIntervalSince(self.started),
         "settled":final, "hasTiming":true, "words":words])
       }
       self.finish()
      } catch { self.fail("On-device transcription stopped: \(error.localizedDescription)") }
     }
     return true
    }
    fallbackReason = "SpeechTranscriber is unavailable for this device or language."
   } catch { fallbackReason = error.localizedDescription }
  }
#endif
  guard !stopping, !finishing else { return false }
  guard recognizer?.supportsOnDeviceRecognition == true else {
   fail("On-device dictation is unavailable for this language."); return false
  }
  let status = await withCheckedContinuation { continuation in
   SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
  }
  guard !stopping, !finishing else { return false }
  guard status == .authorized else {
   fail("Allow Speech Recognition for Live Annotation in macOS Privacy & Security."); return false
  }
  var engine = ["type":"engine", "name":"apple-sfspeech"]
  engine["reason"] = fallbackReason
  emit(engine)
  newRequest()
  return true
 }

 func appendAudio(_ buffer: AVAudioPCMBuffer) {
  if let analyzerAppend {
   do { try analyzerAppend(buffer) }
   catch { DispatchQueue.main.async { self.fail(error.localizedDescription) } }
  } else {
   requestLock.lock(); request?.append(buffer); requestLock.unlock()
  }
 }

 func start() {
  guard let device = AVCaptureDevice.default(for: .audio) else { fail("No microphone is available in macOS Sound settings."); return }
  microphoneName = device.localizedName
  do {
   let input = try AVCaptureDeviceInput(device: device)
   let output = AVCaptureAudioDataOutput()
   output.audioSettings = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsNonInterleaved: false]
   output.setSampleBufferDelegate(self, queue: audioQueue)
   capture.beginConfiguration()
   guard capture.canAddInput(input), capture.canAddOutput(output) else { capture.commitConfiguration(); fail("Unable to capture audio from " + microphoneName + "."); return }
   capture.addInput(input); capture.addOutput(output); capture.commitConfiguration()
   captureObserver = NotificationCenter.default.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: capture, queue: .main) { note in
    let error = note.userInfo?[AVCaptureSessionErrorKey] as? NSError
    self.fail("Microphone capture stopped: " + (error?.localizedDescription ?? self.microphoneName))
   }
   emit(["type":"input", "name":microphoneName])
   captureQueue.async {
    self.capture.startRunning()
    DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
     if !self.receivedAudio && !self.stopping && !self.finishing { self.fail("No audio is arriving from " + self.microphoneName + ". Reconnect this microphone or select another input in macOS Sound settings.") }
    }
   }
  } catch { fail("The microphone could not start: \(error.localizedDescription)") }
 }
 func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
  guard let description = CMSampleBufferGetFormatDescription(sampleBuffer) else { return }
  let format = AVAudioFormat(cmAudioFormatDescription: description)
  let count = CMSampleBufferGetNumSamples(sampleBuffer)
  guard count > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)) else { return }
  buffer.frameLength = AVAudioFrameCount(count)
  guard CMSampleBufferCopyPCMDataIntoAudioBufferList(sampleBuffer, at: 0, frameCount: Int32(count), into: buffer.mutableAudioBufferList) == noErr else { return }
  let level = inputGain.process(buffer)
  let firstSample = Date().addingTimeInterval(-Double(count) / format.sampleRate)
  DispatchQueue.main.async {
   guard !self.finishing else { return }
   if !self.receivedAudio {
    self.receivedAudio = true
    self.started = firstSample
    if !self.stopping { emit(["type":"ready", "startedAt":self.started.timeIntervalSince1970 * 1000]) }
   }
   if Date().timeIntervalSince(self.lastLevel) > 0.08 { self.lastLevel = Date(); emit(["type":"level", "value":level]) }
  }
  appendAudio(buffer)
 }
 func startFile(_ url: URL) {
  do {
   let file = try AVAudioFile(forReading: url)
   started = Date()
   emit(["type":"ready", "startedAt":started.timeIntervalSince1970 * 1000])
   fileTimer = Timer.scheduledTimer(withTimeInterval: 1024 / file.processingFormat.sampleRate, repeats: true) { timer in
    guard file.framePosition < file.length else { timer.invalidate(); self.stop(); return }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 1024) else { self.fail("Unable to read audio fixture"); return }
    do { try file.read(into: buffer, frameCount: 1024); _ = self.inputGain.process(buffer); self.receivedAudio = true; self.appendAudio(buffer) }
    catch { timer.invalidate(); self.fail(error.localizedDescription) }
   }
  } catch { fail(error.localizedDescription) }
 }
 func newRequest() {
  generation += 1; let current = generation, base = current == 1 ? 0 : Date().timeIntervalSince(started)
  let next = SFSpeechAudioBufferRecognitionRequest()
  next.taskHint = .dictation; next.shouldReportPartialResults = true; next.requiresOnDeviceRecognition = true; next.addsPunctuation = true; requestLock.lock(); request = next; requestLock.unlock()
  task = recognizer?.recognitionTask(with: next) { result, error in
   DispatchQueue.main.async {
    guard current == self.generation else { return }
    if let result {
     if !result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { self.receivedSpeech = true }
     self.partial = result.bestTranscription.segments.map { ["text":$0.substring, "start":base + $0.timestamp, "end":base + $0.timestamp + $0.duration] }
     emit(["type":"recognition", "task":current, "at":Date().timeIntervalSince(self.started), "settled":result.isFinal || result.speechRecognitionMetadata != nil, "hasTiming":result.bestTranscription.segments.contains { $0.duration > 0 }, "words":self.partial])
     if result.isFinal { self.completed += self.partial; self.partial = []; if self.stopping { self.finish() } else { self.newRequest() }; return }
    }
    if let error { if self.stopping { self.finish() } else { self.fail("Dictation stopped: \(error.localizedDescription)") } }
   }
  }
 }
 func stop() {
  guard !stopping else { return }; stopping = true; fileTimer?.invalidate()
  captureQueue.async {
   if self.capture.isRunning { self.capture.stopRunning() }
   // Drain captured buffers before asking Speech for the final result.
   self.audioQueue.async {
    if let analyzerStop = self.analyzerStop { analyzerStop() }
    else { self.requestLock.lock(); self.request?.endAudio(); self.requestLock.unlock() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 8) { self.finish() }
   }
  }
 }
 func finish() {
  guard !finishing else { return }; finishing = true; fileTimer?.invalidate()
  if !receivedSpeech && !reportedError {
   let message = receivedAudio ? "Audio was captured from " + microphoneName + ", but no speech could be transcribed. Check that this is the microphone you are speaking into." : "No audio was received from " + microphoneName + ". Reconnect it or choose another input in macOS Sound settings."
   emit(["type":"error", "code":receivedAudio ? "no_speech" : "no_audio", "message":message])
  }
  captureQueue.async {
   if self.capture.isRunning { self.capture.stopRunning() }
   DispatchQueue.main.async { emit(["type":"done"]); exit(0) }
  }
 }

}
var fileTask: SFSpeechRecognitionTask?
let dictation = Dictation()
let checking = CommandLine.arguments.contains("--check")
if !checking && argument("--control") == nil && !CommandLine.arguments.contains("--file") && !CommandLine.arguments.contains("--stream-file") { DispatchQueue.global().async {
 while let line = readLine() { if line == "stop" { DispatchQueue.main.async { dictation.stop() } } else if line == "cancel" { exit(0) } }; exit(0)
} }
if let control = argument("--control") {
 let parent = argument("--parent").flatMap(Int32.init)
 Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in
  if let parent, kill(parent, 0) != 0 { exit(0) }
  if let command = try? String(contentsOfFile: control, encoding: .utf8) { if command == "cancel" { exit(0) }; if command == "stop" { dictation.stop() } }
 }
}
if eventFile != nil { _ = NSApplication.shared; NSApplication.shared.setActivationPolicy(.accessory) }
if !checking { emit(["type":"boot", "pid":ProcessInfo.processInfo.processIdentifier]) }
Task { @MainActor in
 if checking {
  var modern = false
#if ENABLE_SPEECH_ANALYZER
  if #available(macOS 26.0, *), preferSpeechAnalyzer, SpeechTranscriber.isAvailable {
   modern = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: locale)) != nil
  }
#endif
  let legacy = recognizer?.supportsOnDeviceRecognition ?? false
  emit(["available":modern || legacy, "locale":locale, "engine":modern ? "apple-speech-analyzer" : "apple-sfspeech"])
  exit(0)
 }
 if let file = argument("--file") {
  SFSpeechRecognizer.requestAuthorization { status in
   guard status == .authorized, recognizer?.supportsOnDeviceRecognition == true else {
    emit(["type":"error", "message":"On-device speech recognition is unavailable."]); exit(1)
   }
   let request = SFSpeechURLRecognitionRequest(url: URL(fileURLWithPath: file))
   request.requiresOnDeviceRecognition = true; request.addsPunctuation = true
   fileTask = recognizer?.recognitionTask(with: request) { result, error in
    if let result, result.isFinal { emit(["type":"done", "text":result.bestTranscription.formattedString, "words":result.bestTranscription.segments.map { ["text":$0.substring,"start":$0.timestamp,"end":$0.timestamp+$0.duration] }]); exit(0) }
    if let error { emit(["type":"error", "message":error.localizedDescription]); exit(1) }
   }
  }
  return
 }
 if let file = argument("--stream-file") {
  if await dictation.prepareRecognition() { dictation.startFile(URL(fileURLWithPath: file)) }
  return
 }
 emit(["type":"permission", "message":"Waiting for microphone access…"])
 guard await AVCaptureDevice.requestAccess(for: .audio) else {
  dictation.fail("Allow Microphone access for Live Annotation in macOS Privacy & Security."); return
 }
 if await dictation.prepareRecognition() { dictation.start() }
}
if eventFile != nil { NSApplication.shared.run() } else { RunLoop.main.run() }
