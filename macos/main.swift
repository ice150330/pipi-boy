import Cocoa
import WebKit
import CoreGraphics
import ApplicationServices
import Carbon
import CoreAudio
import AudioToolbox

@available(macOS 14.2, *)
final class SystemAudioMeter {
    private var tapID: AudioObjectID = AudioObjectID(kAudioObjectUnknown)
    private var aggregateID: AudioObjectID = AudioObjectID(kAudioObjectUnknown)
    private var ioProcID: AudioDeviceIOProcID? = nil
    private var isRunning = false
    private let onReading: (Double, Double, Double, Double, Double, Double) -> Void
    private let onStatus: (String) -> Void
    private var reportedLive = false

    // Lightweight DSP state (runs on CoreAudio IO thread)
    private var lpBass: Float = 0
    private var lpMid: Float = 0
    private var peakEnv: Float = 0.06
    private var avgBass: Float = 0.12
    private var smoothLevel: Float = 0
    private var smoothBass: Float = 0
    private var smoothMid: Float = 0
    private var smoothHigh: Float = 0
    private var lastEmitTime: TimeInterval = 0
    private var lastBeatTime: TimeInterval = 0

    init(
        onReading: @escaping (Double, Double, Double, Double, Double, Double) -> Void,
        onStatus: @escaping (String) -> Void = { _ in }
    ) {
        self.onReading = onReading
        self.onStatus = onStatus
    }

    func start() {
        guard !isRunning else { return }
        reportedLive = false

        let tapDesc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
        tapDesc.name = "FanSouleMusicMeterTap"
        tapDesc.isPrivate = true
        tapDesc.muteBehavior = .unmuted

        var createdTap = AudioObjectID(kAudioObjectUnknown)
        let tapErr = AudioHardwareCreateProcessTap(tapDesc, &createdTap)
        guard tapErr == noErr, createdTap != AudioObjectID(kAudioObjectUnknown) else {
            DispatchQueue.main.async { self.onStatus("denied") }
            return
        }
        tapID = createdTap

        let aggUID = "dev.wkk.fan-soule.audiometer.\(UUID().uuidString)"
        let tapEntry: [String: Any] = [
            kAudioSubTapUIDKey: tapDesc.uuid.uuidString,
            kAudioSubTapDriftCompensationKey: true
        ]
        let aggDesc: [String: Any] = [
            kAudioAggregateDeviceNameKey: "FanSoule Audio Meter",
            kAudioAggregateDeviceUIDKey: aggUID,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceTapListKey: [tapEntry]
        ]

        var createdAgg = AudioObjectID(kAudioObjectUnknown)
        let aggErr = AudioHardwareCreateAggregateDevice(aggDesc as CFDictionary, &createdAgg)
        guard aggErr == noErr, createdAgg != AudioObjectID(kAudioObjectUnknown) else {
            AudioHardwareDestroyProcessTap(tapID)
            tapID = AudioObjectID(kAudioObjectUnknown)
            return
        }
        aggregateID = createdAgg

        var createdProc: AudioDeviceIOProcID? = nil
        let procErr = AudioDeviceCreateIOProcIDWithBlock(&createdProc, aggregateID, nil) { [weak self] _, inInputData, _, _, _ in
            self?.processInput(inInputData)
        }
        guard procErr == noErr, let proc = createdProc else {
            stop()
            return
        }
        ioProcID = proc

        let startErr = AudioDeviceStart(aggregateID, proc)
        guard startErr == noErr else {
            DispatchQueue.main.async { self.onStatus("denied") }
            stop()
            return
        }
        isRunning = true
        DispatchQueue.main.async { self.onStatus("ready") }
    }

    func stop() {
        isRunning = false
        if aggregateID != AudioObjectID(kAudioObjectUnknown) {
            if let proc = ioProcID {
                AudioDeviceStop(aggregateID, proc)
                AudioDeviceDestroyIOProcID(aggregateID, proc)
                ioProcID = nil
            }
            AudioHardwareDestroyAggregateDevice(aggregateID)
            aggregateID = AudioObjectID(kAudioObjectUnknown)
        }
        if tapID != AudioObjectID(kAudioObjectUnknown) {
            AudioHardwareDestroyProcessTap(tapID)
            tapID = AudioObjectID(kAudioObjectUnknown)
        }
    }

    private func processInput(_ inInputData: UnsafePointer<AudioBufferList>) {
        let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inInputData))
        var sumSq: Float = 0
        var bassSq: Float = 0
        var midSq: Float = 0
        var highSq: Float = 0
        var sampleCount: Int = 0

        let aBass: Float = 0.024  // ~180Hz low-pass at 48kHz
        let aMid: Float = 0.16    // ~1.3kHz low-pass at 48kHz

        for buf in abl {
            guard let raw = buf.mData, buf.mDataByteSize > 0 else { continue }
            let count = Int(buf.mDataByteSize) / MemoryLayout<Float>.size
            guard count > 0 else { continue }
            let ptr = raw.assumingMemoryBound(to: Float.self)
            let strideStep = max(1, Int(buf.mNumberChannels))
            var i = 0
            while i < count {
                var s = ptr[i]
                if strideStep == 2 && i + 1 < count {
                    s = (s + ptr[i + 1]) * 0.5
                }
                lpBass += aBass * (s - lpBass)
                lpMid += aMid * (s - lpMid)
                let mid = lpMid - lpBass
                let high = s - lpMid

                sumSq += s * s
                bassSq += lpBass * lpBass
                midSq += mid * mid
                highSq += high * high
                sampleCount += 1
                i += strideStep
            }
        }

        guard sampleCount > 0 else { return }
        let inv = 1.0 / Float(sampleCount)
        let rms = sqrtf(sumSq * inv)
        let bassRms = sqrtf(bassSq * inv)
        let midRms = sqrtf(midSq * inv)
        let highRms = sqrtf(highSq * inv)

        // Adaptive peak envelope (fast rise, gentle 4s decay) so quiet & loud songs both show full dynamic range!
        if rms > peakEnv {
            peakEnv = peakEnv * 0.72 + rms * 0.28
        } else {
            peakEnv = max(0.025, peakEnv * 0.9965)
        }

        let normGain = 1.0 / max(0.025, peakEnv * 0.92)
        let rawLevel = min(1.0, rms * normGain)
        let rawBass = min(1.0, bassRms * normGain * 1.45)
        let rawMid = min(1.0, midRms * normGain * 1.55)
        let rawHigh = min(1.0, highRms * normGain * 1.85)

        if rms >= 0.0018 && !reportedLive {
            reportedLive = true
            DispatchQueue.main.async { self.onStatus("live") }
        }
        // Silence gate
        let gatedLevel: Float = rms < 0.0018 ? 0 : rawLevel
        let gatedBass: Float = rms < 0.0018 ? 0 : rawBass
        let gatedMid: Float = rms < 0.0018 ? 0 : rawMid
        let gatedHigh: Float = rms < 0.0018 ? 0 : rawHigh

        smoothLevel = smoothLevel * 0.55 + gatedLevel * 0.45
        smoothBass = smoothBass * 0.45 + gatedBass * 0.55
        smoothMid = smoothMid * 0.55 + gatedMid * 0.45
        smoothHigh = smoothHigh * 0.55 + gatedHigh * 0.45
        avgBass = avgBass * 0.93 + gatedBass * 0.07

        let now = CACurrentMediaTime()
        var beat: Float = 0
        if gatedBass > 0.26 && gatedBass > avgBass * 1.32 && (now - lastBeatTime) > 0.19 {
            beat = min(1.0, (gatedBass - avgBass * 0.9) * 1.8)
            lastBeatTime = now
        }

        if now - lastEmitTime >= 0.04 {
            lastEmitTime = now
            let l = Double(smoothLevel)
            let b = Double(smoothBass)
            let bt = Double(beat)
            let b0 = Double(smoothBass)
            let b1 = Double(smoothMid)
            let b2 = Double(smoothHigh)
            DispatchQueue.main.async { [weak self] in
                self?.onReading(l, b, bt, b0, b1, b2)
            }
        }
    }

    deinit {
        stop()
    }
}

private var gBossKeyDelegate: AppDelegate?
private func bossKeyHandler(_ nextHandler: EventHandlerCallRef?, _ event: EventRef?, _ userData: UnsafeMutableRawPointer?) -> OSStatus {
    var hkID = EventHotKeyID()
    let status = GetEventParameter(
        event,
        EventParamName(kEventParamDirectObject),
        EventParamType(typeEventHotKeyID),
        nil,
        MemoryLayout<EventHotKeyID>.size,
        nil,
        &hkID
    )
    let id = (status == noErr) ? hkID.id : 1
    DispatchQueue.main.async {
        if id == 2 {
            gBossKeyDelegate?.openQuickChat()
        } else if id == 3 {
            gBossKeyDelegate?.triggerJumpBackHotkey()
        } else {
            gBossKeyDelegate?.toggleHide()
        }
    }
    return noErr
}

struct HitRect {
    var x: CGFloat
    var y: CGFloat
    var w: CGFloat
    var h: CGFloat
}

enum AnchorMode: String {
    case focused = "focused"
    case kitty = "kitty"
    case edgeRight = "edge_right"
    case dockBottom = "dock_bottom"
    case free = "free"
}

enum FullscreenPolicy: String {
    case bottomPeek = "bottom_peek"
    case sidePeek = "side_peek"
    case hide = "hide"
}

struct ScreenContext {
    var kittyBounds: CGRect?
    var kittyScreen: NSScreen?
    var kittyOccluded: Bool = false
    var frontmostWindowId: Int = 0
    var frontmostOwner: String = ""
    var frontmostBundleId: String = ""
    var frontmostTitle: String = ""
    var frontmostBounds: CGRect?
    var frontmostScreen: NSScreen
    var isNativeFullscreen: Bool = false
    var isMaximized: Bool = false
}

class PetPanel: NSPanel {
    var allowKeyInput = false
    override var canBecomeKey: Bool { return allowKeyInput }
    override var canBecomeMain: Bool { return false }
}

class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var panel: PetPanel!
    var webView: WKWebView!
    var statusItem: NSStatusItem!
    var settingsWindow: NSWindow?
    var settingsWebView: WKWebView?
    var receiptWindow: NSWindow?
    var receiptWebView: WKWebView?
    var rouletteWindow: NSWindow?
    var rouletteWebView: WKWebView?
    var galleryWindow: NSWindow?
    var galleryWebView: WKWebView?
    var axPollTimer: Timer?
    var axPollTicks: Int = 0
    var lastKnownAXTrusted: Bool = AXIsProcessTrusted()

    var daemonURL = URL(string: "http://127.0.0.1:19527")!
    var anchorMode: AnchorMode = .focused
    var fullscreenPolicy: FullscreenPolicy = .bottomPeek
    var scaleFactor: CGFloat = 1.0
    var hideFromScreenShare: Bool = true
    var bossKeyRef: EventHotKeyRef? = nil
    var chatKeyRef: EventHotKeyRef? = nil
    var jumpKeyRef: EventHotKeyRef? = nil
    var chatPrevApp: NSRunningApplication? = nil
    var bossKeyHandlerInstalled: Bool = false
    var bossHotkeySpec: String = "Cmd+Shift+."
    var bossHotkeyDisplay: String = "⇧⌘."
    var chatHotkeySpec: String = "Opt+Shift+Space"
    var chatHotkeyDisplay: String = "⌥⇧Space"
    var jumpHotkeySpec: String = "Cmd+."
    var jumpHotkeyDisplay: String = "⌘."
    var lastAudioDeviceName: String = ""
    var isHiddenPet = false
    var isAutoHiddenForFullscreen = false
    var isWiggleMode = false
    var isBarMode = false
    var isInFullscreen = false
    var isDragging = false
    var dragStartedFree = false
    var dragLifted = false
    var dragStartMouse: NSPoint = .zero
    var dragStartOrigin: NSPoint = .zero
    var dragLiftOffsetFromMouse: NSPoint = .zero
    var lastDragMouse: NSPoint = .zero
    var lastDragTime: TimeInterval = 0
    var dragOriginMode: String = ""
    var tempFreeOrigin: NSPoint? = nil
    var tempFreeSetAt: TimeInterval = 0
    var tempFreeWindowId: Int = 0

    var hitRects: [HitRect] = []
    var lastEffectiveMode: String = "focused_bar"
    var lastHasSupport: Bool = true
    var lastSurfaceKind: String = "window_outer_top"
    var lastFocusedOwner: String = ""
    var lastFocusedKey: String = ""
    var lastTrackedWindowId: Int = 0
    var followAlpha: CGFloat = 0.34
    var focusDebounceTimer: Timer? = nil
    var freeOrigin: NSPoint? = nil
    var edgeYRatio: CGFloat = 0.28      // vertical ratio along right bezel (0.06..0.84)
    var bottomXRatio: CGFloat = 0.96    // horizontal ratio along bottom bezel (0.04..0.98)

    // Smooth frame interpolation state
    var targetFrame: NSRect? = nil
    var lastCursorSent: NSPoint = .zero
    var lastCursorTime: TimeInterval = 0
    var cursorInsidePanel = false

    var trackTimer: Timer?
    var animTimer: Timer?
    var idleTimer: Timer?
    var reloadTimer: Timer?
    var lastReportedIdleSec: Double = 0
    var screenLockedAt: TimeInterval? = nil
    var lastUnlockSentAt: TimeInterval = 0
    var audioMeter: SystemAudioMeter? = nil
    var audioStopTimer: Timer? = nil
    var audioMeterStatus: String = "idle"
    var managedDaemonProcess: Process? = nil

    // Menu references for checkmark state
    var modeItems: [AnchorMode: NSMenuItem] = [:]
    var fullscreenItems: [FullscreenPolicy: NSMenuItem] = [:]
    var scaleItems: [CGFloat: NSMenuItem] = [:]
    var toggleHideItem: NSMenuItem?
    var stealthItem: NSMenuItem?

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Single-instance guard: terminate any existing duplicate FanSoule instance
        if let bundleId = Bundle.main.bundleIdentifier {
            let myPid = ProcessInfo.processInfo.processIdentifier
            for app in NSRunningApplication.runningApplications(withBundleIdentifier: bundleId) {
                if app.processIdentifier != myPid {
                    app.terminate()
                }
            }
        }

        if let portEnv = ProcessInfo.processInfo.environment["FAN_SOULE_PORT"],
           let url = URL(string: "http://127.0.0.1:\(portEnv)") {
            daemonURL = url
        }

        ensureBundledDaemonIfNeeded()
        setupMenuBar()
        setupPanel()
        observeWorkspaceNotifications()
        registerGlobalBossKey()
        observeAudioOutputDevice()
        loadWebView()
        startTrackingTimers()
    }

    func isDaemonReachable(timeoutSec: Double = 0.25) -> Bool {
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        var req = URLRequest(url: daemonURL.appendingPathComponent("health"))
        req.timeoutInterval = timeoutSec
        URLSession.shared.dataTask(with: req) { _, resp, err in
            if err == nil, let http = resp as? HTTPURLResponse, http.statusCode == 200 {
                ok = true
            }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + timeoutSec + 0.05)
        return ok
    }

    func ensureBundledDaemonIfNeeded() {
        guard let resURL = Bundle.main.resourceURL else { return }
        let daemonBin = resURL.appendingPathComponent("fan-soule-daemon")
        guard FileManager.default.isExecutableFile(atPath: daemonBin.path) else { return }
        // If an external/dev daemon is already listening on the configured port, attach to it cleanly
        if isDaemonReachable(timeoutSec: 0.2) { return }

        let fm = FileManager.default
        let appSupport = fm.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/FanSoule", isDirectory: true)
        let logDir = fm.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Logs/FanSoule", isDirectory: true)
        try? fm.createDirectory(at: appSupport, withIntermediateDirectories: true)
        try? fm.createDirectory(at: logDir, withIntermediateDirectories: true)

        let logFile = logDir.appendingPathComponent("daemon.log")
        if !fm.fileExists(atPath: logFile.path) {
            fm.createFile(atPath: logFile.path, contents: nil)
        }

        let proc = Process()
        proc.executableURL = daemonBin
        var env = ProcessInfo.processInfo.environment
        env["FAN_SOULE_RESOURCES_DIR"] = resURL.path
        env["FAN_SOULE_DATA_DIR"] = appSupport.path
        env["FAN_SOULE_APP_PATH"] = Bundle.main.bundlePath
        if let port = daemonURL.port {
            env["FAN_SOULE_PORT"] = String(port)
        }
        proc.environment = env
        if let fh = try? FileHandle(forWritingTo: logFile) {
            fh.seekToEndOfFile()
            proc.standardOutput = fh
            proc.standardError = fh
        }
        do {
            try proc.run()
            managedDaemonProcess = proc
            // Wait briefly for local Bun server to start listening before initial WKWebView load
            for _ in 0..<12 {
                if isDaemonReachable(timeoutSec: 0.15) { break }
                Thread.sleep(forTimeInterval: 0.1)
            }
        } catch {
            managedDaemonProcess = nil
        }
    }

    func stopManagedDaemon() {
        if let proc = managedDaemonProcess, proc.isRunning {
            proc.terminate()
        }
        managedDaemonProcess = nil
    }

    func applicationWillTerminate(_ notification: Notification) {
        audioMeter?.stop()
        stopManagedDaemon()
    }

    func observeWorkspaceNotifications() {
        let nc = NSWorkspace.shared.notificationCenter
        nc.addObserver(
            self,
            selector: #selector(handleSpaceOrAppChange),
            name: NSWorkspace.activeSpaceDidChangeNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleSpaceOrAppChange),
            name: NSWorkspace.didActivateApplicationNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleScreenParametersChanged),
            name: NSApplication.didChangeScreenParametersNotification,
            object: nil
        )
        // Screen lock / unlock & sleep / wake notifications for warm welcome-back greetings
        let dnc = DistributedNotificationCenter.default()
        dnc.addObserver(
            self,
            selector: #selector(handleScreenLocked),
            name: Notification.Name("com.apple.screenIsLocked"),
            object: nil
        )
        dnc.addObserver(
            self,
            selector: #selector(handleScreenUnlocked),
            name: Notification.Name("com.apple.screenIsUnlocked"),
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleScreenLocked),
            name: NSWorkspace.screensDidSleepNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleScreenUnlocked),
            name: NSWorkspace.didWakeNotification,
            object: nil
        )
    }

    @objc func handleScreenLocked() {
        if screenLockedAt == nil {
            screenLockedAt = Date().timeIntervalSince1970
        }
        postDaemon(path: "event", payload: [
            "type": "screen_locked",
            "source": "macos"
        ])
    }

    @objc func handleScreenUnlocked() {
        let now = Date().timeIntervalSince1970
        if now - lastUnlockSentAt < 3.0 {
            return
        }
        lastUnlockSentAt = now
        let awaySec = screenLockedAt.map { max(0, Int(round(now - $0))) } ?? 0
        screenLockedAt = nil

        // Delay slightly so macOS unlock fade-in completes and the user sees Fan Soule's greeting!
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.55) { [weak self] in
            guard let self = self else { return }
            self.updateWindowPosition(force: true)
            if !self.isHiddenPet && !self.isAutoHiddenForFullscreen {
                self.panel.orderFrontRegardless()
            }
            self.postDaemon(path: "event", payload: [
                "type": "screen_unlocked",
                "source": "macos",
                "awaySec": awaySec
            ])
        }
    }

    @objc func handleScreenParametersChanged() {
        // Guard free-mode origin if an external monitor was unplugged or rearranged
        if let fo = freeOrigin {
            let onAnyScreen = NSScreen.screens.contains { $0.frame.insetBy(dx: -80, dy: -80).contains(fo) }
            if !onAnyScreen, let mainVis = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame {
                freeOrigin = NSPoint(x: round(mainVis.maxX - panel.frame.width - 40), y: round(mainVis.minY + 120))
            }
        }
        updateWindowPosition(force: true)
        if !isHiddenPet && !isAutoHiddenForFullscreen {
            panel.orderFrontRegardless()
        }
    }

    @objc func handleSpaceOrAppChange() {
        if panel.allowKeyInput,
           let front = NSWorkspace.shared.frontmostApplication,
           front.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            panel.allowKeyInput = false
            chatPrevApp = nil
            webView.evaluateJavaScript("window.__fanCloseChat && window.__fanCloseChat();", completionHandler: nil)
        }
        updateWindowPosition(force: true)
        if !isHiddenPet && !isAutoHiddenForFullscreen {
            panel.orderFrontRegardless()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self = self else { return }
            self.updateWindowPosition(force: true)
            if !self.isHiddenPet && !self.isAutoHiddenForFullscreen {
                self.panel.orderFrontRegardless()
            }
        }
    }

    func parseHotkeySpec(_ raw: String) -> (modifiers: UInt32, keyCode: UInt32, display: String)? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return nil }
        let parts = trimmed.split(separator: "+").map { String($0).trimmingCharacters(in: .whitespaces) }
        guard let keyPart = parts.last, !keyPart.isEmpty else { return nil }

        var mods: UInt32 = 0
        var hasCtrl = false, hasOpt = false, hasShift = false, hasCmd = false
        for p in parts.dropLast() {
            switch p.lowercased() {
            case "cmd", "command", "meta", "⌘": mods |= UInt32(cmdKey); hasCmd = true
            case "shift", "⇧": mods |= UInt32(shiftKey); hasShift = true
            case "opt", "option", "alt", "⌥": mods |= UInt32(optionKey); hasOpt = true
            case "ctrl", "control", "⌃": mods |= UInt32(controlKey); hasCtrl = true
            default: break
            }
        }
        guard mods != 0 else { return nil }

        let keyMap: [String: (Int, String)] = [
            "a": (kVK_ANSI_A, "A"), "b": (kVK_ANSI_B, "B"), "c": (kVK_ANSI_C, "C"), "d": (kVK_ANSI_D, "D"),
            "e": (kVK_ANSI_E, "E"), "f": (kVK_ANSI_F, "F"), "g": (kVK_ANSI_G, "G"), "h": (kVK_ANSI_H, "H"),
            "i": (kVK_ANSI_I, "I"), "j": (kVK_ANSI_J, "J"), "k": (kVK_ANSI_K, "K"), "l": (kVK_ANSI_L, "L"),
            "m": (kVK_ANSI_M, "M"), "n": (kVK_ANSI_N, "N"), "o": (kVK_ANSI_O, "O"), "p": (kVK_ANSI_P, "P"),
            "q": (kVK_ANSI_Q, "Q"), "r": (kVK_ANSI_R, "R"), "s": (kVK_ANSI_S, "S"), "t": (kVK_ANSI_T, "T"),
            "u": (kVK_ANSI_U, "U"), "v": (kVK_ANSI_V, "V"), "w": (kVK_ANSI_W, "W"), "x": (kVK_ANSI_X, "X"),
            "y": (kVK_ANSI_Y, "Y"), "z": (kVK_ANSI_Z, "Z"),
            "0": (kVK_ANSI_0, "0"), "1": (kVK_ANSI_1, "1"), "2": (kVK_ANSI_2, "2"), "3": (kVK_ANSI_3, "3"),
            "4": (kVK_ANSI_4, "4"), "5": (kVK_ANSI_5, "5"), "6": (kVK_ANSI_6, "6"), "7": (kVK_ANSI_7, "7"),
            "8": (kVK_ANSI_8, "8"), "9": (kVK_ANSI_9, "9"),
            ".": (kVK_ANSI_Period, "."), ",": (kVK_ANSI_Comma, ","), "/": (kVK_ANSI_Slash, "/"),
            ";": (kVK_ANSI_Semicolon, ";"), "'": (kVK_ANSI_Quote, "'"), "[": (kVK_ANSI_LeftBracket, "["),
            "]": (kVK_ANSI_RightBracket, "]"), "-": (kVK_ANSI_Minus, "-"), "=": (kVK_ANSI_Equal, "="),
            "`": (kVK_ANSI_Grave, "`"), "\\": (kVK_ANSI_Backslash, "\\"), "space": (kVK_Space, "Space"),
            "f1": (kVK_F1, "F1"), "f2": (kVK_F2, "F2"), "f3": (kVK_F3, "F3"), "f4": (kVK_F4, "F4"),
            "f5": (kVK_F5, "F5"), "f6": (kVK_F6, "F6"), "f7": (kVK_F7, "F7"), "f8": (kVK_F8, "F8"),
            "f9": (kVK_F9, "F9"), "f10": (kVK_F10, "F10"), "f11": (kVK_F11, "F11"), "f12": (kVK_F12, "F12")
        ]
        guard let (kc, dispKey) = keyMap[keyPart.lowercased()] else { return nil }
        let disp = (hasCtrl ? "⌃" : "") + (hasOpt ? "⌥" : "") + (hasShift ? "⇧" : "") + (hasCmd ? "⌘" : "") + dispKey
        return (mods, UInt32(kc), disp)
    }

    func updateHideMenuTitle() {
        let suffix = bossHotkeyDisplay.isEmpty ? "" : "（\(bossHotkeyDisplay)）"
        toggleHideItem?.title = (isHiddenPet ? "👀 显示梵醺儿" : "🙈 暂时隐藏梵醺儿") + suffix
    }

    func applyBossHotkey(_ spec: String) {
        if let ref = bossKeyRef {
            UnregisterEventHotKey(ref)
            bossKeyRef = nil
        }
        bossHotkeySpec = spec
        guard let parsed = parseHotkeySpec(spec) else {
            bossHotkeyDisplay = ""
            updateHideMenuTitle()
            return
        }
        if !bossKeyHandlerInstalled {
            gBossKeyDelegate = self
            var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), bossKeyHandler, 1, &eventType, nil, nil)
            bossKeyHandlerInstalled = true
        }
        let hotKeyID = EventHotKeyID(signature: OSType(0x4653424B), id: 1) // 'FSBK'
        RegisterEventHotKey(parsed.keyCode, parsed.modifiers, hotKeyID, GetApplicationEventTarget(), 0, &bossKeyRef)
        bossHotkeyDisplay = parsed.display
        updateHideMenuTitle()
    }

    func applyChatHotkey(_ spec: String) {
        if let ref = chatKeyRef {
            UnregisterEventHotKey(ref)
            chatKeyRef = nil
        }
        chatHotkeySpec = spec
        guard let parsed = parseHotkeySpec(spec) else {
            chatHotkeyDisplay = ""
            return
        }
        if !bossKeyHandlerInstalled {
            gBossKeyDelegate = self
            var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), bossKeyHandler, 1, &eventType, nil, nil)
            bossKeyHandlerInstalled = true
        }
        let chatHotKeyID = EventHotKeyID(signature: OSType(0x46534348), id: 2) // 'FSCH'
        RegisterEventHotKey(parsed.keyCode, parsed.modifiers, chatHotKeyID, GetApplicationEventTarget(), 0, &chatKeyRef)
        chatHotkeyDisplay = parsed.display
    }

    func applyJumpHotkey(_ spec: String) {
        if let ref = jumpKeyRef {
            UnregisterEventHotKey(ref)
            jumpKeyRef = nil
        }
        jumpHotkeySpec = spec
        guard let parsed = parseHotkeySpec(spec) else {
            jumpHotkeyDisplay = ""
            return
        }
        if !bossKeyHandlerInstalled {
            gBossKeyDelegate = self
            var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), bossKeyHandler, 1, &eventType, nil, nil)
            bossKeyHandlerInstalled = true
        }
        let jumpHotKeyID = EventHotKeyID(signature: OSType(0x46534A50), id: 3) // 'FSJP'
        RegisterEventHotKey(parsed.keyCode, parsed.modifiers, jumpHotKeyID, GetApplicationEventTarget(), 0, &jumpKeyRef)
        jumpHotkeyDisplay = parsed.display
    }

    func registerGlobalBossKey() {
        applyBossHotkey(bossHotkeySpec)
        applyChatHotkey(chatHotkeySpec)
        applyJumpHotkey(jumpHotkeySpec)
    }

    @objc func triggerJumpBackHotkey() {
        let url = daemonURL.appendingPathComponent("jump/focus")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 2.0
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["allowRecent": true], options: [])

        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self = self else { return }
            guard let data = data,
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  (obj["ok"] as? Bool) == true,
                  let target = obj["target"] as? [String: Any] else {
                DispatchQueue.main.async {
                    if !self.isHiddenPet && !self.isAutoHiddenForFullscreen {
                        self.webView.evaluateJavaScript("window.__fanSnapToast && window.__fanSnapToast('🍷 暂时没有待切回的后台任务窗口哦达令～');", completionHandler: nil)
                    }
                }
                return
            }
            let hints = (target["appHints"] as? [String]) ?? []
            let bundleId = target["bundleId"] as? String
            let titleHint = target["titleHint"] as? String
            DispatchQueue.main.async {
                self.focusTargetWindow(appHints: hints, bundleId: bundleId, titleHint: titleHint)
                self.webView.evaluateJavaScript("window.__fanJumpAck && window.__fanJumpAck();", completionHandler: nil)
            }
        }.resume()
    }

    @objc func openQuickChat() {
        if isHiddenPet {
            toggleHide()
        }
        if isAutoHiddenForFullscreen {
            setAutoHiddenForFullscreen(false)
        }
        if let front = NSWorkspace.shared.frontmostApplication,
           front.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            chatPrevApp = front
        }
        panel.allowKeyInput = true
        panel.ignoresMouseEvents = false
        panel.orderFrontRegardless()
        NSApp.activate(ignoringOtherApps: true)
        panel.makeKey()
        webView.evaluateJavaScript("window.__fanOpenChat && window.__fanOpenChat();", completionHandler: nil)
    }

    func closeQuickChat(restoreFocus: Bool) {
        panel.allowKeyInput = false
        if restoreFocus, let prev = chatPrevApp, !prev.isTerminated {
            if let url = prev.bundleURL {
                let cfg = NSWorkspace.OpenConfiguration()
                cfg.activates = true
                NSWorkspace.shared.openApplication(at: url, configuration: cfg, completionHandler: nil)
            } else {
                prev.activate()
            }
        }
        chatPrevApp = nil
    }

    func currentAudioOutputDeviceName() -> String {
        var deviceId = AudioDeviceID(0)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &deviceId) == noErr,
              deviceId != 0 else {
            return ""
        }
        var nameRef: CFString? = nil
        var nameSize = UInt32(MemoryLayout<CFString?>.size)
        var nameAddr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyDeviceNameCFString,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let status = withUnsafeMutablePointer(to: &nameRef) { ptr in
            AudioObjectGetPropertyData(deviceId, &nameAddr, 0, nil, &nameSize, ptr)
        }
        guard status == noErr, let cfStr = nameRef else { return "" }
        return cfStr as String
    }

    func observeAudioOutputDevice() {
        lastAudioDeviceName = currentAudioOutputDeviceName()
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, DispatchQueue.main) { [weak self] _, _ in
            guard let self = self else { return }
            let next = self.currentAudioOutputDeviceName()
            guard !next.isEmpty, next != self.lastAudioDeviceName else { return }
            self.lastAudioDeviceName = next
            let lower = next.lowercased()
            let isHeadphones =
                lower.contains("airpods") ||
                lower.contains("headphone") ||
                lower.contains("earbud") ||
                lower.contains("beats") ||
                lower.contains("sony") ||
                lower.contains("bose") ||
                lower.contains("wh-1000") ||
                lower.contains("wf-1000") ||
                lower.contains("buds") ||
                lower.contains("耳机") ||
                lower.contains("外置") ||
                lower.contains("external")
            self.postDaemon(path: "event", payload: [
                "type": "audio_output_changed",
                "source": "macos",
                "device": next,
                "isHeadphones": isHeadphones
            ])
        }
    }

    func buildTimerSubmenu() -> NSMenu {
        let sub = NSMenu()
        let presets: [(String, Int, String)] = [
            ("🍜 3 分钟（泡面）", 180, "泡面好了"),
            ("☕ 10 分钟（小休）", 600, "小休结束"),
            ("🍅 25 分钟（番茄钟）", 1500, "番茄钟"),
            ("⏰ 45 分钟（专注）", 2700, "专注时间")
        ]
        for (title, sec, label) in presets {
            let item = NSMenuItem(title: title, action: #selector(actionStartPresetTimer(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = ["seconds": sec, "label": label]
            sub.addItem(item)
        }
        sub.addItem(.separator())
        let custom = NSMenuItem(title: "✏️ 自定义倒计时…", action: #selector(actionCustomTimer), keyEquivalent: "")
        custom.target = self
        sub.addItem(custom)
        let cancel = NSMenuItem(title: "🛑 取消当前倒计时", action: #selector(actionCancelTimer), keyEquivalent: "")
        cancel.target = self
        sub.addItem(cancel)
        return sub
    }

    func applyScreenShareStealth() {
        panel.sharingType = hideFromScreenShare ? .none : .readOnly
        stealthItem?.state = hideFromScreenShare ? .on : .off
    }

    func setupMenuBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.title = "🍷"
            button.toolTip = "梵醺儿桌宠 (Fan Soule)"
        }

        let menu = NSMenu()
        let titleItem = NSMenuItem(title: "梵醺儿 · Vibe Coding 桌宠", action: nil, keyEquivalent: "")
        titleItem.isEnabled = false
        menu.addItem(titleItem)
        menu.addItem(.separator())

        // Anchor mode items
        let modeConfigs: [(AnchorMode, String)] = [
            (.focused, "🎯 跟随聚焦对话框（爬上蠕动）"),
            (.kitty, "🍺 仅贴 Kitty 酒桌"),
            (.edgeRight, "🧱 屏幕右边缘横向探头"),
            (.dockBottom, "⚓ 桌面底部 Dock 上沿"),
            (.free, "🪽 自由小酒台（可任意拖拽）")
        ]
        for (mode, label) in modeConfigs {
            let item = NSMenuItem(title: label, action: #selector(selectMode(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = mode.rawValue
            item.state = (mode == anchorMode) ? .on : .off
            menu.addItem(item)
            modeItems[mode] = item
        }

        // Fullscreen policy submenu
        let fsSubmenu = NSMenu()
        let fsConfigs: [(FullscreenPolicy, String)] = [
            (.bottomPeek, "👀 屏幕底边缩头探头（推荐·零穿帮）"),
            (.sidePeek, "🧱 屏幕右侧 90° 横向贴墙探头"),
            (.hide, "🫥 全屏自动隐身（退出全屏自动回来）")
        ]
        for (policy, label) in fsConfigs {
            let item = NSMenuItem(title: label, action: #selector(selectFullscreenPolicy(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = policy.rawValue
            item.state = (policy == fullscreenPolicy) ? .on : .off
            fsSubmenu.addItem(item)
            fullscreenItems[policy] = item
        }
        let fsMenuItem = NSMenuItem(title: "🖥️ 全屏时行为", action: nil, keyEquivalent: "")
        fsMenuItem.submenu = fsSubmenu
        menu.addItem(fsMenuItem)

        menu.addItem(.separator())

        // Quick actions
        let cocktailMenuItem = NSMenuItem(title: "🍸 万魔殿特调酒单", action: nil, keyEquivalent: "")
        cocktailMenuItem.submenu = buildCocktailSubmenu()
        menu.addItem(cocktailMenuItem)

        let galleryItem = NSMenuItem(title: "🖼️ 63张表情图鉴 & 成就", action: #selector(openGalleryWindow), keyEquivalent: "")
        galleryItem.target = self
        menu.addItem(galleryItem)

        let drinkItem = NSMenuItem(title: "🍷 快速倒一杯 (+8%)", action: #selector(actionDrink), keyEquivalent: "")
        drinkItem.target = self
        menu.addItem(drinkItem)

        let ethItem = NSMenuItem(title: "🧪 灌生命之水 (99.5%)", action: #selector(actionEthanol), keyEquivalent: "")
        ethItem.target = self
        menu.addItem(ethItem)

        let wiggleItem = NSMenuItem(title: "🐛 触发防久坐边缘蠕动", action: #selector(actionWiggle), keyEquivalent: "")
        wiggleItem.target = self
        menu.addItem(wiggleItem)

        let danceItem = NSMenuItem(title: "📺 看梵醺儿跳舞 (小电视)", action: #selector(actionDanceTv), keyEquivalent: "")
        danceItem.target = self
        menu.addItem(danceItem)

        let timerMenuItem = NSMenuItem(title: "⏱ 气泡倒计时", action: nil, keyEquivalent: "")
        timerMenuItem.submenu = buildTimerSubmenu()
        menu.addItem(timerMenuItem)

        let receiptItem = NSMenuItem(title: "📜 今日酒馆收工账单", action: #selector(openReceiptWindow), keyEquivalent: "")
        receiptItem.target = self
        menu.addItem(receiptItem)

        let soberItem = NSMenuItem(title: "💧 喝水醒酒（重置酒精/久坐）", action: #selector(actionSober), keyEquivalent: "")
        soberItem.target = self
        menu.addItem(soberItem)

        let musicItem = NSMenuItem(title: "🎵 切换音乐联动（开/关）", action: #selector(actionMusicToggle), keyEquivalent: "")
        musicItem.target = self
        menu.addItem(musicItem)

        let stealth = NSMenuItem(title: "🛡️ 录屏/共享屏幕自动隐身（防社死）", action: #selector(toggleScreenShareStealth), keyEquivalent: "")
        stealth.target = self
        stealth.state = hideFromScreenShare ? .on : .off
        menu.addItem(stealth)
        stealthItem = stealth

        let axItem = NSMenuItem(title: "🔓 授权辅助功能（精准爬上输入框）", action: #selector(actionRequestAX), keyEquivalent: "")
        axItem.target = self
        menu.addItem(axItem)

        let settingsItem = NSMenuItem(title: "⚙️ 偏好设置…", action: #selector(openSettingsWindow), keyEquivalent: ",")
        settingsItem.target = self
        menu.addItem(settingsItem)

        menu.addItem(.separator())

        // Scale submenu
        let scaleSubmenu = NSMenu()
        for (sc, label) in [(CGFloat(0.75), "小 (75%)"), (CGFloat(1.0), "标准 (100%)"), (CGFloat(1.25), "大 (125%)")] {
            let item = NSMenuItem(title: label, action: #selector(selectScale(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = sc
            item.state = (sc == scaleFactor) ? .on : .off
            scaleSubmenu.addItem(item)
            scaleItems[sc] = item
        }
        let scaleMenuItem = NSMenuItem(title: "📐 缩放大小", action: nil, keyEquivalent: "")
        scaleMenuItem.submenu = scaleSubmenu
        menu.addItem(scaleMenuItem)

        let hideItem = NSMenuItem(title: "🙈 暂时隐藏梵醺儿（⇧⌘.）", action: #selector(toggleHide), keyEquivalent: ".")
        hideItem.keyEquivalentModifierMask = [.command, .shift]
        hideItem.target = self
        menu.addItem(hideItem)
        toggleHideItem = hideItem

        let reloadItem = NSMenuItem(title: "🔄 重新加载界面", action: #selector(reloadUI), keyEquivalent: "")
        reloadItem.target = self
        menu.addItem(reloadItem)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "退出梵醺儿", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    func setupPanel() {
        let initialRect = NSRect(x: 200, y: 200, width: 640, height: 240)
        panel = PetPanel(
            contentRect: initialRect,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.level = .floating
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.sharingType = hideFromScreenShare ? .none : .readOnly

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "fanBridge")
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")

        webView = WKWebView(frame: initialRect, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        panel.contentView = webView
        panel.orderFrontRegardless()
    }

    func loadWebView() {
        var req = URLRequest(url: daemonURL)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        webView.load(req)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        scheduleReload()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        scheduleReload()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        reloadTimer?.invalidate()
        reloadTimer = nil
        pushHostState()
    }

    func scheduleReload() {
        reloadTimer?.invalidate()
        reloadTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { [weak self] _ in
            self?.loadWebView()
        }
    }

    // MARK: - JS Bridge
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "hitRects":
            if let arr = body["rects"] as? [[String: Any]] {
                var parsed: [HitRect] = []
                for item in arr {
                    if let x = item["x"] as? Double,
                       let y = item["y"] as? Double,
                       let w = item["w"] as? Double,
                       let h = item["h"] as? Double {
                        parsed.append(HitRect(x: CGFloat(x), y: CGFloat(y), w: CGFloat(w), h: CGFloat(h)))
                    }
                }
                self.hitRects = parsed
            }
        case "setWiggle":
            if let active = body["active"] as? Bool {
                if self.isWiggleMode != active {
                    self.isWiggleMode = active
                    self.updatePanelLevel()
                    self.updateWindowPosition(force: true)
                }
            }
        case "setBarMode":
            if let active = body["active"] as? Bool {
                if self.isBarMode != active {
                    self.isBarMode = active
                    if !active {
                        self.panel.allowKeyInput = false
                    }
                    self.updatePanelLevel()
                    self.updateWindowPosition(force: true)
                    if active {
                        self.panel.ignoresMouseEvents = false
                        self.panel.orderFrontRegardless()
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { [weak self] in
                            self?.webView.evaluateJavaScript("window.__fanBarReady && window.__fanBarReady();", completionHandler: nil)
                        }
                    }
                } else if active {
                    self.webView.evaluateJavaScript("window.__fanBarReady && window.__fanBarReady();", completionHandler: nil)
                }
            }
        case "barInputFocus":
            let focused = (body["focused"] as? Bool) ?? false
            self.panel.allowKeyInput = focused
            if focused {
                self.panel.ignoresMouseEvents = false
                self.panel.orderFrontRegardless()
                NSApp.activate(ignoringOtherApps: true)
                self.panel.makeKey()
            }
        case "setMode":
            if let raw = body["mode"] as? String, let mode = AnchorMode(rawValue: raw) {
                self.applyMode(mode, persist: true)
            }
        case "setFullscreenPolicy":
            if let raw = body["policy"] as? String, let policy = FullscreenPolicy(rawValue: raw) {
                self.applyFullscreenPolicy(policy, persist: true)
            }
        case "openSettings":
            self.openSettingsWindow()
        case "openReceipt":
            self.openReceiptWindow()
        case "openRoulette":
            self.openRouletteWindow()
        case "openGallery":
            self.openGalleryWindow()
        case "orderCocktail":
            if let cid = body["cocktailId"] as? String {
                self.postDaemon(path: "bar/order", payload: ["cocktailId": cid])
            }
        case "showContextMenu":
            self.showNativeContextMenu()
        case "chatClose":
            let restore = (body["restoreFocus"] as? Bool) ?? true
            self.closeQuickChat(restoreFocus: restore)
        case "focusWindow":
            if let target = body["target"] as? [String: Any] {
                let hints = (target["appHints"] as? [String]) ?? []
                let bundleId = target["bundleId"] as? String
                let titleHint = target["titleHint"] as? String
                self.focusTargetWindow(appHints: hints, bundleId: bundleId, titleHint: titleHint)
            }
        case "playSound":
            let soundName = (body["name"] as? String) ?? "Glass"
            if let snd = NSSound(named: NSSound.Name(soundName)) {
                snd.volume = 0.35
                snd.play()
            }
        case "musicPlaying":
            let playing = (body["playing"] as? Bool) ?? false
            self.setAudioMeterActive(playing)
        case "requestAX":
            self.actionRequestAX()
        case "openAudioPrivacy":
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture") {
                NSWorkspace.shared.open(url)
            }
        case "revealApp":
            self.actionRevealApp()
        case "applySettings":
            if let s = body["settings"] as? [String: Any] {
                var needsMove = false
                if let rawMode = s["anchorMode"] as? String, let mode = AnchorMode(rawValue: rawMode), mode != self.anchorMode {
                    self.anchorMode = mode
                    self.tempFreeOrigin = nil
                    for (m, item) in self.modeItems { item.state = (m == mode) ? .on : .off }
                    needsMove = true
                }
                if let rawFs = s["fullscreenPolicy"] as? String, let policy = FullscreenPolicy(rawValue: rawFs), policy != self.fullscreenPolicy {
                    self.fullscreenPolicy = policy
                    for (p, item) in self.fullscreenItems { item.state = (p == policy) ? .on : .off }
                    needsMove = true
                }
                if let sc = s["scale"] as? Double {
                    let nextSc = CGFloat(min(1.5, max(0.6, sc)))
                    if abs(nextSc - self.scaleFactor) > 0.01 {
                        self.scaleFactor = nextSc
                        self.webView.pageZoom = nextSc
                        for (k, item) in self.scaleItems { item.state = (abs(k - nextSc) < 0.02) ? .on : .off }
                        needsMove = true
                    }
                }
                if let stealth = s["hideFromScreenShare"] as? Bool, stealth != self.hideFromScreenShare {
                    self.hideFromScreenShare = stealth
                    self.applyScreenShareStealth()
                }
                if let hk = s["bossHotkey"] as? String, hk != self.bossHotkeySpec {
                    self.applyBossHotkey(hk)
                }
                if let chk = s["chatHotkey"] as? String, chk != self.chatHotkeySpec {
                    self.applyChatHotkey(chk)
                }
                if let jhk = s["jumpHotkey"] as? String, jhk != self.jumpHotkeySpec {
                    self.applyJumpHotkey(jhk)
                }
                if needsMove {
                    self.updateWindowPosition(force: true)
                    self.pushHostState()
                }
            }
        case "dragStart":
            self.isDragging = true
            self.dragStartMouse = NSEvent.mouseLocation
            self.lastDragMouse = self.dragStartMouse
            self.lastDragTime = CACurrentMediaTime()
            self.dragStartOrigin = self.panel.frame.origin
            self.dragOriginMode = self.lastEffectiveMode
            self.dragStartedFree = (self.lastEffectiveMode == "free")
            self.dragLifted = self.dragStartedFree
            self.dragLiftOffsetFromMouse = NSPoint(
                x: self.panel.frame.origin.x - self.dragStartMouse.x,
                y: self.panel.frame.origin.y - self.dragStartMouse.y
            )
            self.targetFrame = nil
            self.panel.ignoresMouseEvents = false
            self.webView.evaluateJavaScript("window.__fanDragStart && window.__fanDragStart();", completionHandler: nil)
        case "dragMove":
            self.stepActiveDrag()
        case "dragEnd":
            self.finishActiveDrag()
        case "quit":
            NSApp.terminate(nil)
        default:
            break
        }
    }

    func sendSnapToast(_ text: String) {
        let escaped = text.replacingOccurrences(of: "'", with: "\\'")
        webView.evaluateJavaScript("window.__fanSnapToast && window.__fanSnapToast('\(escaped)');", completionHandler: nil)
    }

    func expandAppAliases(_ hints: [String]) -> [String] {
        let aliasMap: [String: [String]] = [
            "微信": ["WeChat", "微信"],
            "飞书": ["Feishu", "Lark", "飞书"],
            "音乐": ["Music", "音乐"],
            "备忘录": ["Notes", "备忘录"],
            "访达": ["Finder", "访达"],
            "终端": ["kitty", "Ghostty", "WezTerm", "iTerm2", "Terminal"],
            "浏览器": ["Google Chrome", "Safari", "Arc"],
            "chrome": ["Google Chrome"],
            "设置": ["System Settings", "系统设置"]
        ]
        var out: [String] = []
        for h in hints {
            out.append(h)
            if let extras = aliasMap[h.lowercased()] {
                out.append(contentsOf: extras)
            }
        }
        return out
    }

    func focusTargetWindow(appHints: [String], bundleId: String?, titleHint: String?) {
        let running = NSWorkspace.shared.runningApplications.filter { !$0.isTerminated && $0.activationPolicy == .regular }
        let expandedHints = expandAppAliases(appHints)
        var matchedApp: NSRunningApplication? = nil

        if let bid = bundleId, !bid.isEmpty {
            matchedApp = running.first { ($0.bundleIdentifier ?? "").lowercased() == bid.lowercased() }
        }

        if matchedApp == nil {
            for hint in expandedHints {
                let low = hint.lowercased()
                if let exact = running.first(where: { ($0.localizedName ?? "").lowercased() == low }) {
                    matchedApp = exact
                    break
                }
                if let partial = running.first(where: {
                    let name = ($0.localizedName ?? "").lowercased()
                    let bid = ($0.bundleIdentifier ?? "").lowercased()
                    return name.contains(low) || bid.contains(low)
                }) {
                    matchedApp = partial
                    break
                }
            }
        }

        guard let app = matchedApp else { return }
        if app.isHidden {
            app.unhide()
        }

        let raiseExactWindow = {
            if AXIsProcessTrusted() {
                let appEl = AXUIElementCreateApplication(app.processIdentifier)
                var winsRef: AnyObject?
                if AXUIElementCopyAttributeValue(appEl, kAXWindowsAttribute as CFString, &winsRef) == .success,
                   let wins = winsRef as? [AXUIElement], !wins.isEmpty {
                    var bestWin: AXUIElement = wins[0]
                    if let th = titleHint?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), !th.isEmpty {
                        for w in wins {
                            var tRef: AnyObject?
                            if AXUIElementCopyAttributeValue(w, kAXTitleAttribute as CFString, &tRef) == .success,
                               let title = tRef as? String,
                               title.lowercased().contains(th) {
                                bestWin = w
                                break
                            }
                        }
                    }
                    var minRef: AnyObject?
                    if AXUIElementCopyAttributeValue(bestWin, kAXMinimizedAttribute as CFString, &minRef) == .success,
                       let isMin = minRef as? Bool, isMin {
                        AXUIElementSetAttributeValue(bestWin, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
                    }
                    AXUIElementSetAttributeValue(bestWin, kAXMainAttribute as CFString, kCFBooleanTrue)
                    AXUIElementPerformAction(bestWin, kAXRaiseAction as CFString)
                }
            }
            // Let Fan Soule glide right onto the newly focused window with the user
            self.tempFreeOrigin = nil
            self.followAlpha = 0.30
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { [weak self] in
                self?.updateWindowPosition(force: true)
            }
        }

        // macOS 14+ cooperative activation ignores activateIgnoringOtherApps from inactive accessory apps;
        // NSWorkspace.openApplication goes through LaunchServices and reliably switches Spaces & focuses the app!
        if let bundleURL = app.bundleURL {
            let cfg = NSWorkspace.OpenConfiguration()
            cfg.activates = true
            NSWorkspace.shared.openApplication(at: bundleURL, configuration: cfg) { _, _ in
                DispatchQueue.main.async {
                    raiseExactWindow()
                }
            }
        } else {
            app.activate()
            raiseExactWindow()
        }
    }

    func findSnapWindowEdge(petCenterX: CGFloat, petBottomY: CGFloat, mouse: NSPoint, primaryH: CGFloat) -> (owner: String, rect: CGRect, isTop: Bool)? {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
            return nil
        }
        let selfPid = ProcessInfo.processInfo.processIdentifier
        let snapTol: CGFloat = 88

        for win in list {
            let layer = (win[kCGWindowLayer as String] as? Int) ?? -1
            guard layer == 0 else { continue }
            if let pid = win[kCGWindowOwnerPID as String] as? pid_t, pid == selfPid { continue }
            guard let owner = win[kCGWindowOwnerName as String] as? String else { continue }
            let low = owner.lowercased()
            if low == "fansoule" || low == "梵醺儿桌宠" || low == "window server" || low == "dock" || low == "control center" || low == "systemuiserver" || low == "notification center" || low == "通知中心" {
                continue
            }
            guard let bd = win[kCGWindowBounds as String] as? [String: Any],
                  let r = CGRect(dictionaryRepresentation: bd as CFDictionary),
                  r.width >= 260, r.height >= 160 else { continue }

            let winTopAppKit = primaryH - r.origin.y
            let winBottomAppKit = primaryH - (r.origin.y + r.height)
            let withinX = (petCenterX >= r.minX - 48 && petCenterX <= r.maxX + 48) || (mouse.x >= r.minX - 32 && mouse.x <= r.maxX + 32)
            guard withinX else { continue }

            if abs(petBottomY - winTopAppKit) <= snapTol || abs(mouse.y - winTopAppKit) <= snapTol {
                return (owner, r, true)
            }
            if abs(petBottomY - winBottomAppKit) <= snapTol || abs(mouse.y - winBottomAppKit) <= snapTol {
                return (owner, r, false)
            }
        }
        return nil
    }

    func stepActiveDrag() {
        guard isDragging else { return }
        if (NSEvent.pressedMouseButtons & 1) == 0 {
            finishActiveDrag()
            return
        }
        let now = NSEvent.mouseLocation
        let nowT = CACurrentMediaTime()
        let dt = max(0.012, nowT - lastDragTime)
        let vx = (now.x - lastDragMouse.x) / CGFloat(dt)
        let vy = (now.y - lastDragMouse.y) / CGFloat(dt)
        lastDragMouse = now
        lastDragTime = nowT

        let dx = now.x - dragStartMouse.x
        let dy = now.y - dragStartMouse.y
        let scr = screenForAppKitPoint(now)
        let bounds = isInFullscreen ? scr.frame : scr.visibleFrame

        let isWideBarOrigin = (dragOriginMode == "focused_bar" || dragOriginMode == "kitty_bar" || dragOriginMode == "dock_bottom")

        if !dragLifted && isWideBarOrigin && abs(dy) < 62 {
            // Smooth horizontal slide right along the window/Dock edge — NO accidental tear-off into bar counter!
            let js = String(format: "window.__fanSlideOnBar && window.__fanSlideOnBar(%.1f);", Double(dx))
            webView.evaluateJavaScript(js, completionHandler: nil)
        } else if !dragLifted && dragOriginMode == "fullscreen_bottom_peek" && dy < 110 {
            let maxX = max(bounds.minX, bounds.maxX - panel.frame.width)
            let clampedX = min(max(dragStartOrigin.x + dx, bounds.minX), maxX)
            let span = max(1, maxX - bounds.minX)
            bottomXRatio = min(max((clampedX - bounds.minX) / span, 0.0), 1.0)
            panel.setFrameOrigin(NSPoint(x: round(clampedX), y: round(bounds.minY)))
        } else if !dragLifted && (dragOriginMode == "fullscreen_side_peek" || dragOriginMode == "edge_right") && dx > -100 {
            let clampedY = min(max(dragStartOrigin.y + dy, bounds.minY + 12), bounds.maxY - panel.frame.height - 12)
            let span = max(1, bounds.height - panel.frame.height)
            edgeYRatio = min(max((clampedY - bounds.minY) / span, 0.04), 0.88)
            panel.setFrameOrigin(NSPoint(x: round(bounds.maxX - panel.frame.width), y: round(clampedY)))
        } else {
            // Deliberately lifted off the edge: float temporarily under cursor WITHOUT permanently overwriting anchorMode!
            if !dragLifted {
                dragLifted = true
                let w: CGFloat = round(450 * scaleFactor)
                let h: CGFloat = round(320 * scaleFactor)
                let liftOrigin = NSPoint(
                    x: round(now.x - w + 105 * scaleFactor),
                    y: round(now.y - 78 * scaleFactor)
                )
                dragLiftOffsetFromMouse = NSPoint(x: liftOrigin.x - now.x, y: liftOrigin.y - now.y)
                panel.setFrame(NSRect(origin: liftOrigin, size: NSSize(width: w, height: h)), display: true)
                setEffectiveMode("free", hasSupport: false, surface: "none")
            } else {
                let nextOrigin = NSPoint(
                    x: round(now.x + dragLiftOffsetFromMouse.x),
                    y: round(now.y + dragLiftOffsetFromMouse.y)
                )
                panel.setFrameOrigin(nextOrigin)
            }
        }

        let js = String(format: "window.__fanDragVel && window.__fanDragVel(%.1f, %.1f);", Double(vx), Double(vy))
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func finishActiveDrag() {
        guard isDragging else { return }
        isDragging = false
        webView.evaluateJavaScript("window.__fanDragEnd && window.__fanDragEnd();", completionHandler: nil)

        // If user just slid her smoothly along her existing edge/bezel, stay cleanly attached!
        if !dragLifted {
            if dragOriginMode == "fullscreen_bottom_peek" || dragOriginMode == "fullscreen_side_peek" || dragOriginMode == "edge_right" {
                updateWindowPosition(force: true)
            }
            return
        }

        let mouse = NSEvent.mouseLocation
        let scr = screenForAppKitPoint(mouse)
        let bounds = isInFullscreen ? scr.frame : scr.visibleFrame
        let pf = panel.frame
        let petCenterX = pf.maxX - 105 * scaleFactor
        let petBottomY = pf.minY

        // 1. Magnetic snap to right screen bezel (90° sideways wall peek)
        if mouse.x >= bounds.maxX - 96 || pf.maxX >= bounds.maxX - 36 {
            tempFreeOrigin = nil
            let span = max(1, bounds.height - round(290 * scaleFactor))
            edgeYRatio = min(max((pf.minY - bounds.minY) / span, 0.04), 0.88)
            if isInFullscreen {
                applyFullscreenPolicy(.sidePeek, persist: true)
            } else {
                applyMode(.edgeRight, persist: true)
            }
            sendSnapToast("🧱 贴到右墙边探头啦～")
            return
        }

        // 2. Magnetic snap to bottom screen bezel / Dock
        if mouse.y <= bounds.minY + 90 || petBottomY <= bounds.minY + 64 {
            tempFreeOrigin = nil
            if isInFullscreen {
                let w: CGFloat = round(340 * scaleFactor)
                let span = max(1, bounds.width - w)
                bottomXRatio = min(max((pf.minX - bounds.minX) / span, 0.0), 1.0)
                applyFullscreenPolicy(.bottomPeek, persist: true)
            } else {
                let dockW = round(min(920, bounds.width * 0.72))
                let dockMinX = round(bounds.midX - dockW / 2)
                let ratio = min(max((petCenterX - dockMinX) / max(1, dockW), 0.0), 1.0)
                applyMode(.dockBottom, persist: true)
                let js = String(format: "window.__fanSnapRatio && window.__fanSnapRatio(%.3f);", Double(ratio))
                webView.evaluateJavaScript(js, completionHandler: nil)
            }
            sendSnapToast("⚓ 坐回屏幕底边啦～")
            return
        }

        // 3. Magnetic snap onto ANY visible window's top or bottom edge!
        if !isInFullscreen, let primaryH = NSScreen.screens.first?.frame.height {
            if let hit = findSnapWindowEdge(petCenterX: petCenterX, petBottomY: petBottomY, mouse: mouse, primaryH: primaryH) {
                tempFreeOrigin = nil
                let ratio = min(max((petCenterX - hit.rect.minX) / max(1, hit.rect.width), 0.0), 1.0)
                let isKittyHit = hit.owner.lowercased().contains("kitty")
                let nextMode: AnchorMode = (anchorMode == .kitty && isKittyHit) ? .kitty : .focused
                applyMode(nextMode, persist: true)
                let js = String(format: "window.__fanSnapRatio && window.__fanSnapRatio(%.3f);", Double(ratio))
                webView.evaluateJavaScript(js, completionHandler: nil)
                sendSnapToast("🎯 爬回窗口边边啦～")
                return
            }
        }

        // 4. Dropped in mid-air:
        //    - If user explicitly chose permanent `.free` mode, stay there permanently.
        //    - Otherwise, perch temporarily on the mini bar counter WITHOUT overwriting anchorMode,
        //      and automatically glide back when user switches windows/apps or enters fullscreen!
        if anchorMode == .free {
            freeOrigin = pf.origin
            tempFreeOrigin = nil
            return
        }

        tempFreeOrigin = pf.origin
        tempFreeSetAt = CACurrentMediaTime()
        if let primaryH = NSScreen.screens.first?.frame.height {
            let ctx = inspectScreenContext(primaryHeight: primaryH)
            tempFreeWindowId = ctx.frontmostWindowId
        } else {
            tempFreeWindowId = lastTrackedWindowId
        }
        sendSnapToast("🍷 先在这小吧台歇会儿，你切窗口我就跟过去～")
    }

    // MARK: - Window Tracking, Smooth Animation & Cursor Sensing
    func startTrackingTimers() {
        // Real-time 25Hz focused-window tracking so moving/switching windows feels instant
        trackTimer = Timer.scheduledTimer(withTimeInterval: 0.04, repeats: true) { [weak self] _ in
            self?.updateWindowPosition(force: false)
        }
        animTimer = Timer.scheduledTimer(withTimeInterval: 0.033, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            if self.isDragging {
                self.stepActiveDrag()
            } else {
                self.tickSmoothFrame()
            }
            self.updateHitTestAndCursor()
        }
        // Lightweight system idle-time sensor (zero permissions needed) for AFK sleep/wake & deep-flow pacing
        idleTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            self?.reportUserIdleState()
        }
    }

    func reportUserIdleState() {
        let anyEvent = CGEventType(rawValue: ~0)!
        let idleSec = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyEvent)
        guard idleSec.isFinite && idleSec >= 0 && idleSec < 86400 else { return }
        let prev = lastReportedIdleSec
        lastReportedIdleSec = idleSec
        postDaemon(path: "event", payload: [
            "type": "user_activity",
            "source": "macos",
            "idleSec": round(idleSec * 10) / 10,
            "prevIdleSec": round(prev * 10) / 10
        ])
    }

    func tickSmoothFrame() {
        if isDragging || isHiddenPet || isAutoHiddenForFullscreen { return }
        guard let target = targetFrame else { return }
        let cur = panel.frame
        if framesApproxEqual(cur, target, eps: 0.8) {
            if !framesApproxEqual(cur, target, eps: 0.1) {
                panel.setFrame(target, display: true)
            }
            targetFrame = nil
            return
        }
        let sizeDiff = abs(cur.width - target.width) + abs(cur.height - target.height)
        let curScreen = screenForAppKitPoint(NSPoint(x: cur.midX, y: cur.midY))
        let targetScreen = screenForAppKitPoint(NSPoint(x: target.midX, y: target.midY))
        let switchingMonitors = (curScreen != targetScreen)
        if sizeDiff > 320 || switchingMonitors {
            panel.setFrame(target, display: true)
            targetFrame = nil
            return
        }
        let alpha = followAlpha
        let next = NSRect(
            x: cur.origin.x + (target.origin.x - cur.origin.x) * alpha,
            y: cur.origin.y + (target.origin.y - cur.origin.y) * alpha,
            width: cur.size.width + (target.size.width - cur.size.width) * alpha,
            height: cur.size.height + (target.size.height - cur.size.height) * alpha
        )
        panel.setFrame(next, display: true)
    }

    func updateHitTestAndCursor() {
        if isHiddenPet || isAutoHiddenForFullscreen {
            if !panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = true
            }
            return
        }
        if isDragging {
            if panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = false
            }
            return
        }
        let mouse = NSEvent.mouseLocation
        let frame = panel.frame

        let localX = mouse.x - frame.origin.x
        let localY = frame.size.height - (mouse.y - frame.origin.y)
        let inside = frame.contains(mouse)

        if !inside {
            if !panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = true
            }
        } else if isBarMode {
            // Keep the entire compact bar stage seamlessly interactive (zero hover/click flicker across gaps!)
            if panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = false
            }
        } else {
            var hit = false
            for r in hitRects {
                if localX >= r.x && localX <= (r.x + r.w) && localY >= r.y && localY <= (r.y + r.h) {
                    hit = true
                    break
                }
            }
            if panel.ignoresMouseEvents == hit {
                panel.ignoresMouseEvents = !hit
            }
        }

        let movedDist = hypot(mouse.x - lastCursorSent.x, mouse.y - lastCursorSent.y)
        if movedDist >= 2.0 || inside != cursorInsidePanel {
            let nowT = CACurrentMediaTime()
            let dt = max(0.016, nowT - lastCursorTime)
            let vx = (mouse.x - lastCursorSent.x) / CGFloat(dt)
            let vy = -(mouse.y - lastCursorSent.y) / CGFloat(dt)
            lastCursorSent = mouse
            lastCursorTime = nowT
            cursorInsidePanel = inside

            let js = String(
                format: "window.__fanCursor && window.__fanCursor(%.1f, %.1f, %.0f, %.0f, %@);",
                Double(localX), Double(localY), Double(vx), Double(vy), inside ? "true" : "false"
            )
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func screenContaining(cgPoint: CGPoint, primaryHeight: CGFloat) -> NSScreen {
        let appKitPoint = NSPoint(x: cgPoint.x, y: primaryHeight - cgPoint.y)
        for s in NSScreen.screens {
            if s.frame.contains(appKitPoint) {
                return s
            }
        }
        return NSScreen.main ?? NSScreen.screens[0]
    }

    func isCGPointOnAnyScreen(_ cgPoint: CGPoint, primaryHeight: CGFloat) -> Bool {
        let appKitPoint = NSPoint(x: cgPoint.x, y: primaryHeight - cgPoint.y)
        return NSScreen.screens.contains { $0.frame.contains(appKitPoint) }
    }

    func screenForAppKitPoint(_ pt: NSPoint) -> NSScreen {
        for s in NSScreen.screens {
            if s.frame.contains(pt) {
                return s
            }
        }
        return NSScreen.main ?? NSScreen.screens[0]
    }

    func axFocusedWindowRect(pid: pid_t) -> CGRect? {
        guard AXIsProcessTrusted() else { return nil }
        let appEl = AXUIElementCreateApplication(pid)
        var winRef: AnyObject?
        guard AXUIElementCopyAttributeValue(appEl, kAXFocusedWindowAttribute as CFString, &winRef) == .success,
              let winObj = winRef else { return nil }
        let winEl = winObj as! AXUIElement
        var posRef: AnyObject?
        var sizeRef: AnyObject?
        guard AXUIElementCopyAttributeValue(winEl, kAXPositionAttribute as CFString, &posRef) == .success,
              AXUIElementCopyAttributeValue(winEl, kAXSizeAttribute as CFString, &sizeRef) == .success,
              let pVal = posRef, let sVal = sizeRef else { return nil }
        var pt = CGPoint.zero
        var sz = CGSize.zero
        guard AXValueGetValue(pVal as! AXValue, .cgPoint, &pt),
              AXValueGetValue(sVal as! AXValue, .cgSize, &sz),
              sz.width >= 180, sz.height >= 120 else { return nil }
        return CGRect(origin: pt, size: sz)
    }

    func inspectScreenContext(primaryHeight: CGFloat) -> ScreenContext {
        let fallbackScreen = NSScreen.main ?? NSScreen.screens[0]
        var ctx = ScreenContext(frontmostScreen: fallbackScreen)

        let frontApp = NSWorkspace.shared.frontmostApplication
        let frontAppPid = frontApp?.processIdentifier
        let frontAppName = frontApp?.localizedName ?? ""
        ctx.frontmostOwner = frontAppName
        ctx.frontmostBundleId = frontApp?.bundleIdentifier ?? ""

        // 1. If Accessibility is granted, read exact focused window rect for multi-window precision
        var axWinRect: CGRect? = nil
        if let pid = frontAppPid, pid != ProcessInfo.processInfo.processIdentifier {
            axWinRect = axFocusedWindowRect(pid: pid)
        }

        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
            return ctx
        }

        var frontWindowFound = false
        var firstRealWindow: (id: Int, owner: String, title: String, rect: CGRect, scr: NSScreen)? = nil
        var largeOccludingRect: CGRect? = nil

        let selfPid = ProcessInfo.processInfo.processIdentifier
        for win in list {
            let layer = (win[kCGWindowLayer as String] as? Int) ?? -1
            guard layer == 0 else { continue }
            let winPid = win[kCGWindowOwnerPID as String] as? pid_t
            if winPid == selfPid { continue }
            guard let owner = win[kCGWindowOwnerName as String] as? String else { continue }
            let lowerOwner = owner.lowercased()
            if lowerOwner == "fansoule" || lowerOwner == "梵醺儿桌宠" || lowerOwner == "window server" || lowerOwner == "dock" || lowerOwner == "control center" || lowerOwner == "systemuiserver" || lowerOwner == "notification center" || lowerOwner == "通知中心" {
                continue
            }
            let alpha = (win[kCGWindowAlpha as String] as? Double) ?? 1.0
            if alpha < 0.05 { continue }

            guard let boundsDict = win[kCGWindowBounds as String] as? [String: Any],
                  let x = boundsDict["X"] as? CGFloat,
                  let y = boundsDict["Y"] as? CGFloat,
                  let w = boundsDict["Width"] as? CGFloat,
                  let h = boundsDict["Height"] as? CGFloat else { continue }
            if w < 180 || h < 120 { continue }

            let winId = (win[kCGWindowNumber as String] as? Int) ?? 0
            let title = (win[kCGWindowName as String] as? String) ?? ""
            let rect = CGRect(x: x, y: y, width: w, height: h)
            let scr = screenContaining(cgPoint: CGPoint(x: rect.midX, y: rect.midY), primaryHeight: primaryHeight)

            if firstRealWindow == nil {
                firstRealWindow = (winId, owner, title, rect, scr)
            }

            let pidMatches = (frontAppPid != nil && winPid == frontAppPid)
            let nameMatches = (!frontAppName.isEmpty && lowerOwner == frontAppName.lowercased())
            if !frontWindowFound && (frontAppPid == nil || pidMatches || nameMatches) {
                frontWindowFound = true
                let finalRect = axWinRect ?? rect
                let finalScr = screenContaining(cgPoint: CGPoint(x: finalRect.midX, y: finalRect.midY), primaryHeight: primaryHeight)
                ctx.frontmostWindowId = winId
                ctx.frontmostBounds = finalRect
                ctx.frontmostOwner = owner
                ctx.frontmostTitle = title
                ctx.frontmostScreen = finalScr

                let full = finalScr.frame
                let vis = finalScr.visibleFrame
                let coversFullFrame = (finalRect.width >= full.width - 8 && finalRect.height >= full.height - 8)
                let menuBarHidden = (vis.height >= full.height - 2) && (finalRect.width >= full.width - 20 && finalRect.height >= full.height - 48)
                ctx.isNativeFullscreen = coversFullFrame || menuBarHidden
                ctx.isMaximized = (finalRect.width >= vis.width - 20 && finalRect.height >= vis.height - 28)
            }

            if lowerOwner == "kitty" && ctx.kittyBounds == nil {
                if let occ = largeOccludingRect {
                    let kittyTopStrip = CGRect(x: rect.minX + 20, y: rect.minY, width: max(40, rect.width - 40), height: 40)
                    if occ.intersects(kittyTopStrip) && occ.width >= rect.width * 0.85 {
                        ctx.kittyOccluded = true
                    }
                }
                if !ctx.kittyOccluded {
                    ctx.kittyBounds = rect
                    ctx.kittyScreen = scr
                }
            } else if largeOccludingRect == nil && (w >= scr.visibleFrame.width * 0.82 && h >= scr.visibleFrame.height * 0.78) {
                largeOccludingRect = rect
            }
        }

        // Fallback: if frontmost app uses a helper/localized process name, use WindowServer's true frontmost window!
        if !frontWindowFound, let first = firstRealWindow {
            let finalRect = axWinRect ?? first.rect
            let finalScr = screenContaining(cgPoint: CGPoint(x: finalRect.midX, y: finalRect.midY), primaryHeight: primaryHeight)
            ctx.frontmostWindowId = first.id
            ctx.frontmostBounds = finalRect
            if ctx.frontmostOwner.isEmpty { ctx.frontmostOwner = first.owner }
            ctx.frontmostTitle = first.title
            ctx.frontmostScreen = finalScr

            let full = finalScr.frame
            let vis = finalScr.visibleFrame
            let coversFullFrame = (finalRect.width >= full.width - 8 && finalRect.height >= full.height - 8)
            let menuBarHidden = (vis.height >= full.height - 2) && (finalRect.width >= full.width - 20 && finalRect.height >= full.height - 48)
            ctx.isNativeFullscreen = coversFullFrame || menuBarHidden
            ctx.isMaximized = (finalRect.width >= vis.width - 20 && finalRect.height >= vis.height - 28)
        }

        return ctx
    }

    func updatePanelLevel() {
        if isWiggleMode || isBarMode || isInFullscreen {
            panel.level = .statusBar
        } else {
            panel.level = .floating
        }
    }

    func setAutoHiddenForFullscreen(_ shouldHide: Bool) {
        if isAutoHiddenForFullscreen == shouldHide { return }
        isAutoHiddenForFullscreen = shouldHide
        if isHiddenPet { return }
        if shouldHide {
            panel.orderOut(nil)
        } else {
            panel.orderFrontRegardless()
        }
    }

    func scheduleFrame(_ target: NSRect, force: Bool) {
        if force {
            if !framesApproxEqual(panel.frame, target, eps: 1.0) {
                panel.setFrame(target, display: true)
            }
            targetFrame = nil
        } else if !framesApproxEqual(targetFrame ?? panel.frame, target, eps: 1.2) {
            targetFrame = target
        }
    }

    func applyFullscreenLayout(bounds: NSRect, force: Bool) {
        switch fullscreenPolicy {
        case .hide:
            setAutoHiddenForFullscreen(true)
            setEffectiveMode("fullscreen_hidden", hasSupport: false, surface: "none")
        case .sidePeek:
            setAutoHiddenForFullscreen(false)
            // Sideways -90deg peek with flat-cut waist flush against physical RIGHT bezel!
            let w: CGFloat = round(440 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let clampedY = round(bounds.minY + (bounds.height - h) * edgeYRatio)
            let target = NSRect(x: round(bounds.maxX - w), y: clampedY, width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("fullscreen_side_peek", hasSupport: false, surface: "side_wall")
        case .bottomPeek:
            setAutoHiddenForFullscreen(false)
            // Upright peek with flat-cut waist flush against physical BOTTOM bezel (window inner bottom)!
            let w: CGFloat = round(450 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let span = max(0, bounds.width - w)
            let x = round(bounds.minX + span * bottomXRatio)
            let target = NSRect(x: x, y: round(bounds.minY), width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("fullscreen_bottom_peek", hasSupport: true, surface: "window_inner_bottom")
        }
    }

    // Query exact focused text input / dialog box via Accessibility API (if user granted Accessibility)
    func focusedAXBoxBounds(primaryHeight: CGFloat, containerWindow: CGRect?) -> CGRect? {
        guard AXIsProcessTrusted() else { return nil }
        let systemWide = AXUIElementCreateSystemWide()
        var focusedRef: AnyObject?
        let err = AXUIElementCopyAttributeValue(systemWide, kAXFocusedUIElementAttribute as CFString, &focusedRef)
        guard err == .success, let elObj = focusedRef else { return nil }
        let el = elObj as! AXUIElement

        func rectOf(_ elem: AXUIElement) -> CGRect? {
            var posRef: AnyObject?
            var sizeRef: AnyObject?
            guard AXUIElementCopyAttributeValue(elem, kAXPositionAttribute as CFString, &posRef) == .success,
                  AXUIElementCopyAttributeValue(elem, kAXSizeAttribute as CFString, &sizeRef) == .success,
                  let pVal = posRef, let sVal = sizeRef else { return nil }
            var pt = CGPoint.zero
            var sz = CGSize.zero
            guard AXValueGetValue(pVal as! AXValue, .cgPoint, &pt),
                  AXValueGetValue(sVal as! AXValue, .cgSize, &sz) else { return nil }
            return CGRect(origin: pt, size: sz)
        }

        func roleOf(_ elem: AXUIElement) -> String {
            var r: AnyObject?
            if AXUIElementCopyAttributeValue(elem, kAXRoleAttribute as CFString, &r) == .success,
               let s = r as? String { return s }
            return ""
        }

        var current = el
        for _ in 0..<5 {
            let role = roleOf(current)
            let isRealDialogOrInput =
                role == "AXTextArea" ||
                role == "AXTextField" ||
                role == "AXComboBox" ||
                role == "AXSheet" ||
                role == "AXDialog" ||
                role == "AXPopover"
            if isRealDialogOrInput, let r = rectOf(current), r.width >= 200, r.height >= 24, r.height <= 520 {
                // Verify the box lies on a connected monitor (supports left/right AND top/bottom multi-screen!)
                let onAnyMonitor = isCGPointOnAnyScreen(CGPoint(x: r.midX, y: r.midY), primaryHeight: primaryHeight)
                if let win = containerWindow {
                    let expandedWin = win.insetBy(dx: -16, dy: -16)
                    if expandedWin.intersects(r) && onAnyMonitor {
                        return r
                    }
                } else if onAnyMonitor {
                    return r
                }
            }
            var parentRef: AnyObject?
            if AXUIElementCopyAttributeValue(current, kAXParentAttribute as CFString, &parentRef) == .success,
               let p = parentRef {
                current = p as! AXUIElement
            } else {
                break
            }
        }
        return nil
    }

    func updateWindowPosition(force: Bool) {
        if isHiddenPet || isDragging { return }
        guard let primaryScreen = NSScreen.screens.first else { return }
        let primaryH = primaryScreen.frame.height
        let ctx = inspectScreenContext(primaryHeight: primaryH)
        let activeScreen = ctx.frontmostScreen

        // Grounded anti-sedentary wiggle mode: ALWAYS anchored flush on a real horizontal rim
        // (active window bottom/top edge or screen physical bottom bezel — NEVER floating in mid-air!)
        if isWiggleMode {
            setAutoHiddenForFullscreen(false)
            isInFullscreen = ctx.isNativeFullscreen
            updatePanelLevel()
            let bounds = ctx.isNativeFullscreen ? activeScreen.frame : activeScreen.visibleFrame
            let wiggleH: CGFloat = round(280 * scaleFactor)
            var target = NSRect(x: round(bounds.minX), y: round(bounds.minY), width: round(bounds.width), height: wiggleH)
            if !ctx.isNativeFullscreen, let fb = ctx.frontmostBounds {
                let winScr = ctx.frontmostScreen
                let vis = winScr.visibleFrame
                let winTopAppKit = primaryH - fb.origin.y
                let winBottomAppKit = primaryH - (fb.origin.y + fb.height)
                let w = min(max(fb.width, 460), vis.width)
                let x = min(max(fb.origin.x, vis.minX), vis.maxX - w)
                if winTopAppKit + wiggleH * 0.72 <= vis.maxY + 8 {
                    // Crawl along the outer top border of the active window
                    target = NSRect(x: round(x), y: round(winTopAppKit - 3), width: round(w), height: wiggleH)
                } else {
                    // Crawl along the inner bottom border of the active window
                    target = NSRect(x: round(x), y: round(max(vis.minY, winBottomAppKit)), width: round(w), height: wiggleH)
                }
            }
            scheduleFrame(target, force: force)
            setEffectiveMode("wiggle_break", hasSupport: true, surface: "window_inner_bottom")
            return
        }

        // In-overlay Pandemonium Bar Counter mode (live floating drinking roulette right in front of Fan Soule!)
        if isBarMode {
            setAutoHiddenForFullscreen(false)
            isInFullscreen = ctx.isNativeFullscreen
            updatePanelLevel()
            let bounds = ctx.isNativeFullscreen ? activeScreen.frame : activeScreen.visibleFrame
            let barW = min(round(620 * max(0.92, min(1.15, scaleFactor))), bounds.width - 20)
            let barH = min(round(500 * max(0.92, min(1.15, scaleFactor))), bounds.height - 20)
            let x = round(bounds.midX - barW * 0.5)
            let y = round(bounds.minY + 12)
            let target = NSRect(x: x, y: y, width: barW, height: barH)
            scheduleFrame(target, force: force)
            setEffectiveMode("bar_table", hasSupport: true, surface: "bar_counter")
            return
        }

        let wasFullscreen = isInFullscreen
        isInFullscreen = ctx.isNativeFullscreen
        if wasFullscreen != isInFullscreen {
            updatePanelLevel()
        }

        // Detect real-time window switch (including switching between windows of the same app!)
        let switchedWindow = (ctx.frontmostWindowId != 0 && ctx.frontmostWindowId != lastTrackedWindowId)
        if switchedWindow {
            lastTrackedWindowId = ctx.frontmostWindowId
            followAlpha = 0.34 // Smooth glide onto newly focused window
            if !isHiddenPet && !isAutoHiddenForFullscreen {
                panel.orderFrontRegardless()
            }
        } else {
            followAlpha = 0.65 // Tight, zero-lag tracking while moving/resizing the same window
        }

        // Report focused app changes (debounced 180ms) so Fan Soule adapts her scene/mood immediately!
        if !ctx.frontmostOwner.isEmpty && ctx.frontmostOwner.lowercased() != "fansoule" && ctx.frontmostOwner != "梵醺儿桌宠" {
            let focusKey = "\(ctx.frontmostWindowId)|\(ctx.frontmostOwner)|\(ctx.frontmostBundleId)|\(ctx.frontmostTitle.prefix(40))"
            if focusKey != lastFocusedKey {
                lastFocusedKey = focusKey
                if ctx.frontmostOwner != lastFocusedOwner {
                    lastFocusedOwner = ctx.frontmostOwner
                    let escaped = ctx.frontmostOwner.replacingOccurrences(of: "'", with: "")
                    webView.evaluateJavaScript("window.__fanFocusChanged && window.__fanFocusChanged('\(escaped)');", completionHandler: nil)
                }
                let appName = ctx.frontmostOwner
                let bundleId = ctx.frontmostBundleId
                let winTitle = ctx.frontmostTitle
                let inFs = ctx.isNativeFullscreen
                focusDebounceTimer?.invalidate()
                focusDebounceTimer = Timer.scheduledTimer(withTimeInterval: 0.18, repeats: false) { [weak self] _ in
                    self?.postDaemon(path: "event", payload: [
                        "type": "app_focus",
                        "source": "macos",
                        "app": appName,
                        "bundleId": bundleId,
                        "title": winTitle,
                        "isFullscreen": inFs
                    ])
                }
            }
        }

    func isImmersiveMediaOrGame(_ ctx: ScreenContext) -> Bool {
        let hay = "\(ctx.frontmostOwner) \(ctx.frontmostBundleId)".lowercased()
        let titleLow = ctx.frontmostTitle.lowercased()
        let videoPlayers = ["iina", "vlc", "quicktime", "infuse", "potplayer", "apple tv", "mpv", "plex", "bilibili", "douyin", "steam", "genshin", "honkai", "minecraft", "league of legends", "balatro", "factorio", "hollow knight"]
        if videoPlayers.contains(where: { hay.contains($0) }) { return true }
        let videoSites = ["bilibili", "哔哩哔哩", "youtube", "netflix", "twitch", "爱奇艺", "腾讯视频", "斗鱼", "虎牙"]
        if videoSites.contains(where: { titleLow.contains($0) }) { return true }
        return false
    }

    // Fullscreen smart handling (auto-hides for fullscreen video/games; otherwise applies bezel policy!)
        if ctx.isNativeFullscreen && anchorMode != .free {
            tempFreeOrigin = nil
            if isImmersiveMediaOrGame(ctx) {
                setAutoHiddenForFullscreen(true)
                setEffectiveMode("fullscreen_hidden", hasSupport: false, surface: "none")
                return
            }
            applyFullscreenLayout(bounds: activeScreen.frame, force: force)
            return
        }

        setAutoHiddenForFullscreen(false)

        // Temporary mid-air perch after dragging: stay put briefly, then intelligently re-attach when user switches windows!
        if let tempOrigin = tempFreeOrigin, anchorMode != .free {
            let elapsed = CACurrentMediaTime() - tempFreeSetAt
            let switchedAway = (ctx.frontmostWindowId != 0 && tempFreeWindowId != 0 && ctx.frontmostWindowId != tempFreeWindowId)
            if switchedAway && elapsed >= 3.0 {
                tempFreeOrigin = nil
                followAlpha = 0.28
            } else {
                let w: CGFloat = round(450 * scaleFactor)
                let target = NSRect(x: tempOrigin.x, y: tempOrigin.y, width: w, height: round(320 * scaleFactor))
                scheduleFrame(target, force: force)
                setEffectiveMode("free", hasSupport: false, surface: "none")
                return
            }
        }

        let barHeight: CGFloat = round(320 * scaleFactor)

        switch anchorMode {
        case .focused:
            if let axBox = focusedAXBoxBounds(primaryHeight: primaryH, containerWindow: ctx.frontmostBounds) {
                let scr = screenContaining(cgPoint: CGPoint(x: axBox.midX, y: axBox.midY), primaryHeight: primaryH)
                let vis = scr.visibleFrame
                let boxTopAppKit = primaryH - axBox.origin.y
                let boxBottomAppKit = primaryH - (axBox.origin.y + axBox.height)
                let desiredW = min(max(axBox.width, 380), vis.width)
                let clampedX = min(max(axBox.origin.x, vis.minX), vis.maxX - desiredW)

                let boxTopY = boxTopAppKit - 3
                let boxHeadroom = vis.maxY - boxTopY
                if boxHeadroom >= round(140 * scaleFactor) {
                    // Sit flush on the dialog/input box outer top edge!
                    let clampedH = min(barHeight, round(boxHeadroom))
                    let target = NSRect(x: round(clampedX), y: round(boxTopY), width: round(desiredW), height: clampedH)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("focused_bar", hasSupport: true, surface: "dialog_outer_top")
                    return
                } else if axBox.height >= 150 {
                    // Sit flush on the dialog/input box inner bottom edge!
                    let target = NSRect(x: round(clampedX), y: round(max(vis.minY, boxBottomAppKit)), width: round(desiredW), height: barHeight)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("focused_bar", hasSupport: true, surface: "dialog_inner_bottom")
                    return
                }
            }

            if let fb = ctx.frontmostBounds {
                let vis = ctx.frontmostScreen.visibleFrame
                let winTopAppKit = primaryH - fb.origin.y
                let winBottomAppKit = primaryH - (fb.origin.y + fb.height)
                let desiredW = min(max(fb.width, 420), vis.width)
                let clampedX = min(max(fb.origin.x, vis.minX), vis.maxX - desiredW)

                let topY = winTopAppKit - 3
                let headroom = vis.maxY - topY
                if headroom >= round(150 * scaleFactor) {
                    // Clamp height to available headroom so macOS never pushes the panel down into the window!
                    let clampedH = min(barHeight, round(headroom))
                    let target = NSRect(x: round(clampedX), y: round(topY), width: round(desiredW), height: clampedH)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("focused_bar", hasSupport: true, surface: "window_outer_top")
                    return
                }

                // Inner bottom edge of the active window (when maximized/near menu bar)
                let bottomY = max(vis.minY, winBottomAppKit)
                let target = NSRect(x: round(clampedX), y: round(bottomY), width: round(desiredW), height: barHeight)
                scheduleFrame(target, force: force)
                setEffectiveMode("focused_bar", hasSupport: true, surface: "window_inner_bottom")
                return
            }

            // Empty desktop with no active window -> sit flush on Dock/screen bottom edge
            let vis = activeScreen.visibleFrame
            let w = round(min(920, vis.width * 0.72))
            let target = NSRect(x: round(vis.midX - w / 2), y: round(vis.minY), width: w, height: barHeight)
            scheduleFrame(target, force: force)
            setEffectiveMode("dock_bottom", hasSupport: true, surface: "dock_bottom")

        case .kitty:
            if let kb = ctx.kittyBounds, let targetScreen = ctx.kittyScreen {
                let vis = targetScreen.visibleFrame
                let kittyTopAppKit = primaryH - kb.origin.y
                let desiredW = min(max(kb.width, 460), vis.width)
                let clampedX = min(max(kb.origin.x, vis.minX), vis.maxX - desiredW)

                let desiredY = kittyTopAppKit - 3
                let headroom = vis.maxY - desiredY
                let hasHeadroom = headroom >= round(150 * scaleFactor)

                if hasHeadroom {
                    let clampedH = min(barHeight, round(headroom))
                    let target = NSRect(x: round(clampedX), y: round(desiredY), width: round(desiredW), height: clampedH)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("kitty_bar", hasSupport: true, surface: "window_outer_top")
                    return
                } else {
                    // Kitty is maximized on normal desktop (NOT native fullscreen!) ->
                    // sit flush on Kitty's inner bottom edge instead of triggering fullscreen auto-hide!
                    let kittyBottomAppKit = primaryH - (kb.origin.y + kb.height)
                    let bottomY = max(vis.minY, kittyBottomAppKit)
                    let target = NSRect(x: round(clampedX), y: round(bottomY), width: round(desiredW), height: barHeight)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("kitty_bar", hasSupport: true, surface: "window_inner_bottom")
                    return
                }
            }
            let vis = activeScreen.visibleFrame
            let w: CGFloat = round(440 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let clampedY = round(vis.minY + (vis.height - h) * edgeYRatio)
            let target = NSRect(x: round(vis.maxX - w), y: clampedY, width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("edge_right", hasSupport: false, surface: "side_wall")

        case .edgeRight:
            let vis = activeScreen.visibleFrame
            let w: CGFloat = round(440 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let clampedY = round(vis.minY + (vis.height - h) * edgeYRatio)
            let target = NSRect(x: round(vis.maxX - w), y: clampedY, width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("edge_right", hasSupport: false, surface: "side_wall")

        case .dockBottom:
            let vis = activeScreen.visibleFrame
            let w = round(min(920, vis.width * 0.72))
            let target = NSRect(x: round(vis.midX - w / 2), y: round(vis.minY), width: w, height: barHeight)
            scheduleFrame(target, force: force)
            setEffectiveMode("dock_bottom", hasSupport: true, surface: "dock_bottom")

        case .free:
            let vis = activeScreen.visibleFrame
            let w: CGFloat = round(450 * scaleFactor)
            let origin = freeOrigin ?? NSPoint(x: round(vis.maxX - w - 40), y: round(vis.minY + 120))
            freeOrigin = origin
            let target = NSRect(x: origin.x, y: origin.y, width: w, height: round(320 * scaleFactor))
            scheduleFrame(target, force: force)
            // Floating freely with no real window/dialog support -> strictly NO wiggling!
            setEffectiveMode("free", hasSupport: false, surface: "none")
        }
    }

    func framesApproxEqual(_ a: NSRect, _ b: NSRect, eps: CGFloat = 1.5) -> Bool {
        return abs(a.origin.x - b.origin.x) < eps &&
               abs(a.origin.y - b.origin.y) < eps &&
               abs(a.size.width - b.size.width) < eps &&
               abs(a.size.height - b.size.height) < eps
    }

    func setEffectiveMode(_ mode: String, hasSupport: Bool = false, surface: String = "none") {
        if lastEffectiveMode != mode || lastHasSupport != hasSupport || lastSurfaceKind != surface {
            lastEffectiveMode = mode
            lastHasSupport = hasSupport
            lastSurfaceKind = surface
            pushHostState()
        }
    }

    func pushHostState() {
        let sup = lastHasSupport ? "true" : "false"
        let js = "window.__fanHostUpdate && window.__fanHostUpdate({ effectiveMode: '\(lastEffectiveMode)', anchorMode: '\(anchorMode.rawValue)', fullscreenPolicy: '\(fullscreenPolicy.rawValue)', scale: \(scaleFactor), hasSupport: \(sup), surface: '\(lastSurfaceKind)' });"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func postDaemon(path: String, payload: [String: Any] = [:]) {
        var req = URLRequest(url: daemonURL.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req).resume()
    }

    func applyMode(_ mode: AnchorMode, persist: Bool = false) {
        anchorMode = mode
        tempFreeOrigin = nil
        for (m, item) in modeItems {
            item.state = (m == mode) ? .on : .off
        }
        updateWindowPosition(force: true)
        pushHostState()
        if persist {
            postDaemon(path: "settings", payload: ["anchorMode": mode.rawValue])
        }
    }

    func applyFullscreenPolicy(_ policy: FullscreenPolicy, persist: Bool = false) {
        fullscreenPolicy = policy
        for (p, item) in fullscreenItems {
            item.state = (p == policy) ? .on : .off
        }
        updateWindowPosition(force: true)
        pushHostState()
        if persist {
            postDaemon(path: "settings", payload: ["fullscreenPolicy": policy.rawValue])
        }
    }

    @objc func openSettingsWindow() {
        if let win = settingsWindow {
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            pushAXStatusToSettings()
            pushAudioStatusToSettings()
            startAXPolling()
            return
        }

        let rect = NSRect(x: 0, y: 0, width: 560, height: 670)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        win.title = "🍷 梵醺儿 · 偏好设置"
        win.isReleasedWhenClosed = false
        win.appearance = NSAppearance(named: .darkAqua)
        win.backgroundColor = NSColor(red: 0.11, green: 0.09, blue: 0.16, alpha: 1.0)
        win.center()

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "fanBridge")
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        let url = daemonURL.appendingPathComponent("settings.html")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        wv.load(req)

        win.contentView = wv
        settingsWindow = win
        settingsWebView = wv

        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            self?.pushAXStatusToSettings()
            self?.startAXPolling()
        }
    }

    func pushAXStatusToSettings() {
        let trusted = AXIsProcessTrusted()
        let prev = lastKnownAXTrusted
        lastKnownAXTrusted = trusted
        let jsBool = trusted ? "true" : "false"
        settingsWebView?.evaluateJavaScript("window.__fanAXStatus && window.__fanAXStatus(\(jsBool));", completionHandler: nil)
        if trusted && !prev {
            updateWindowPosition(force: true)
        }
    }

    func startAXPolling() {
        axPollTicks = 0
        axPollTimer?.invalidate()
        axPollTimer = Timer.scheduledTimer(withTimeInterval: 1.2, repeats: true) { [weak self] timer in
            guard let self = self else { timer.invalidate(); return }
            self.axPollTicks += 1
            self.pushAXStatusToSettings()
            let visible = self.settingsWindow?.isVisible ?? false
            if self.lastKnownAXTrusted || (!visible && self.axPollTicks >= 45) {
                timer.invalidate()
                self.axPollTimer = nil
            }
        }
    }

    // MARK: - Menu Actions
    @objc func selectMode(_ sender: NSMenuItem) {
        if let raw = sender.representedObject as? String, let mode = AnchorMode(rawValue: raw) {
            applyMode(mode, persist: true)
        }
    }

    @objc func selectFullscreenPolicy(_ sender: NSMenuItem) {
        if let raw = sender.representedObject as? String, let policy = FullscreenPolicy(rawValue: raw) {
            applyFullscreenPolicy(policy, persist: true)
        }
    }

    @objc func selectScale(_ sender: NSMenuItem) {
        if let sc = sender.representedObject as? CGFloat {
            scaleFactor = sc
            webView.pageZoom = sc
            for (k, item) in scaleItems {
                item.state = (k == sc) ? .on : .off
            }
            updateWindowPosition(force: true)
            pushHostState()
            postDaemon(path: "settings", payload: ["scale": Double(sc)])
        }
    }

    @objc func actionDrink() {
        postDaemon(path: "event", payload: ["type": "drink", "source": "menu"])
    }

    @objc func actionEthanol() {
        postDaemon(path: "event", payload: ["type": "ethanol_shot", "source": "menu"])
    }

    @objc func actionWiggle() {
        postDaemon(path: "event", payload: ["type": "wiggle_break", "source": "menu"])
    }

    @objc func actionDanceTv() {
        postDaemon(path: "event", payload: ["type": "dance_tv", "source": "menu"])
    }

    @objc func actionSober() {
        postDaemon(path: "event", payload: ["type": "sober_up", "source": "menu"])
    }

    @objc func actionChatRandom() {
        postDaemon(path: "llm/test", payload: [:])
    }

    func showNativeContextMenu() {
        let menu = NSMenu(title: "梵醺儿")

        func addItem(_ title: String, _ action: Selector, obj: Any? = nil, checked: Bool = false) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
            item.target = self
            item.representedObject = obj
            item.state = checked ? .on : .off
            return item
        }

        let chatTitle = chatHotkeyDisplay.isEmpty ? "💬 和醺儿说一句…" : "💬 和醺儿说一句…（\(chatHotkeyDisplay)）"
        menu.addItem(addItem(chatTitle, #selector(openQuickChat)))
        menu.addItem(.separator())

        let barRoot = NSMenuItem(title: "🍸 万魔殿特调酒单", action: nil, keyEquivalent: "")
        barRoot.submenu = buildCocktailSubmenu()
        menu.addItem(barRoot)
        menu.addItem(addItem("🖼️ 63张表情图鉴 & 成就", #selector(openGalleryWindow)))
        menu.addItem(.separator())

        menu.addItem(addItem("🍷 快速倒一杯", #selector(actionDrink)))
        menu.addItem(addItem("💧 喝水醒酒", #selector(actionSober)))
        menu.addItem(addItem("✨ 让醺儿随口说一句", #selector(actionChatRandom)))
        menu.addItem(addItem("🐛 触发防久坐蠕动", #selector(actionWiggle)))
        menu.addItem(.separator())

        let timerRoot = NSMenuItem(title: "⏱ 气泡倒计时", action: nil, keyEquivalent: "")
        timerRoot.submenu = buildTimerSubmenu()
        menu.addItem(timerRoot)

        menu.addItem(addItem("📜 今日酒馆收工账单", #selector(openReceiptWindow)))
        menu.addItem(.separator())

        // Music submenu
        let musicSub = NSMenu()
        musicSub.addItem(addItem("⏯ 播放 / 暂停", #selector(actionMusicPlayPause)))
        musicSub.addItem(addItem("⏭ 下一首", #selector(actionMusicNext)))
        musicSub.addItem(.separator())
        musicSub.addItem(addItem("🎵 开关音乐联动", #selector(actionMusicToggle)))
        let musicRoot = NSMenuItem(title: "🎵 音乐控制", action: nil, keyEquivalent: "")
        musicRoot.submenu = musicSub
        menu.addItem(musicRoot)

        // Anchor mode submenu
        let modeSub = NSMenu()
        let modeList: [(AnchorMode, String)] = [
            (.focused, "🎯 跟随聚焦对话框"),
            (.kitty, "🍺 仅贴 Kitty 酒桌"),
            (.edgeRight, "🧱 屏幕右边缘探头"),
            (.dockBottom, "⚓ 桌面底部 Dock 上沿"),
            (.free, "🪽 自由小酒台")
        ]
        for (m, label) in modeList {
            modeSub.addItem(addItem(label, #selector(selectMode(_:)), obj: m.rawValue, checked: m == anchorMode))
        }
        let modeRoot = NSMenuItem(title: "🎯 停靠模式", action: nil, keyEquivalent: "")
        modeRoot.submenu = modeSub
        menu.addItem(modeRoot)

        // Fullscreen policy submenu
        let fsSub = NSMenu()
        let fsList: [(FullscreenPolicy, String)] = [
            (.bottomPeek, "👀 底边缩头探头"),
            (.sidePeek, "🧱 右侧 90° 贴墙探头"),
            (.hide, "🫥 全屏自动隐身")
        ]
        for (p, label) in fsList {
            fsSub.addItem(addItem(label, #selector(selectFullscreenPolicy(_:)), obj: p.rawValue, checked: p == fullscreenPolicy))
        }
        let fsRoot = NSMenuItem(title: "🖥️ 全屏行为", action: nil, keyEquivalent: "")
        fsRoot.submenu = fsSub
        menu.addItem(fsRoot)

        menu.addItem(.separator())
        menu.addItem(addItem("🛡️ 录屏/共享屏幕隐身", #selector(toggleScreenShareStealth), checked: hideFromScreenShare))
        menu.addItem(addItem("📓 小酒本 & 偏好设置…", #selector(openSettingsWindow)))
        let hideLabel = bossHotkeyDisplay.isEmpty ? "🙈 隐藏梵醺儿" : "🙈 隐藏梵醺儿（\(bossHotkeyDisplay)）"
        menu.addItem(addItem(hideLabel, #selector(toggleHide)))

        let loc = NSEvent.mouseLocation
        menu.popUp(positioning: nil, at: loc, in: nil)
    }

    @objc func openReceiptWindow() {
        if let win = receiptWindow {
            let url = daemonURL.appendingPathComponent("receipt.html")
            var req = URLRequest(url: url)
            req.cachePolicy = .reloadIgnoringLocalCacheData
            receiptWebView?.load(req)
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }

        let rect = NSRect(x: 0, y: 0, width: 450, height: 660)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        win.title = "📜 梵醺儿 · 今日酒馆收工账单"
        win.isReleasedWhenClosed = false
        win.appearance = NSAppearance(named: .darkAqua)
        win.backgroundColor = NSColor(red: 0.11, green: 0.09, blue: 0.16, alpha: 1.0)
        win.center()

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "fanBridge")
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        let url = daemonURL.appendingPathComponent("receipt.html")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        wv.load(req)

        win.contentView = wv
        receiptWindow = win
        receiptWebView = wv

        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func buildCocktailSubmenu() -> NSMenu {
        let sub = NSMenu()
        let drinks: [(String, String)] = [
            ("house_wine", "🍷 万魔殿招牌红酒（+8% BAC）"),
            ("cola_mix", "🥤 禁忌双可乐特调（百事×可口梗图 · +12%）"),
            ("iced_tea", "🧋 长岛冰红茶（表面冰茶暴击 · +16%）"),
            ("hell_martini", "🍸 地狱粉红马提尼（病娇微醺 · +11%）"),
            ("life_water", "🧪 99.5% 生命之水（烈酒暴击 · +38%）")
        ]
        for (cid, label) in drinks {
            let item = NSMenuItem(title: label, action: #selector(actionOrderCocktail(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = cid
            sub.addItem(item)
        }
        sub.addItem(.separator())
        let sober = NSMenuItem(title: "🧊 冰水醒酒（清水局 · 惹她炸毛）", action: #selector(actionOrderCocktail(_:)), keyEquivalent: "")
        sober.target = self
        sober.representedObject = "ice_water"
        sub.addItem(sober)
        return sub
    }

    @objc func actionOrderCocktail(_ sender: NSMenuItem) {
        guard let cid = sender.representedObject as? String else { return }
        postDaemon(path: "bar/order", payload: ["cocktailId": cid])
    }

    @objc func openRouletteWindow() {
        if isHiddenPet {
            toggleHide()
        }
        if isAutoHiddenForFullscreen {
            setAutoHiddenForFullscreen(false)
        }
        panel.orderFrontRegardless()
        webView.evaluateJavaScript("window.__fanOpenBar && window.__fanOpenBar();", completionHandler: nil)
    }

    @objc func openGalleryWindow() {
        if let win = galleryWindow {
            let url = daemonURL.appendingPathComponent("gallery.html")
            var req = URLRequest(url: url)
            req.cachePolicy = .reloadIgnoringLocalCacheData
            galleryWebView?.load(req)
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }

        let rect = NSRect(x: 0, y: 0, width: 690, height: 730)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        win.title = "🖼️ 梵醺儿 · 63张表情图鉴与万魔殿酒单"
        win.isReleasedWhenClosed = false
        win.appearance = NSAppearance(named: .darkAqua)
        win.backgroundColor = NSColor(red: 0.11, green: 0.08, blue: 0.16, alpha: 1.0)
        win.center()

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "fanBridge")
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        let url = daemonURL.appendingPathComponent("gallery.html")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        wv.load(req)

        win.contentView = wv
        galleryWindow = win
        galleryWebView = wv

        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc func toggleScreenShareStealth() {
        hideFromScreenShare.toggle()
        applyScreenShareStealth()
        postDaemon(path: "settings", payload: ["hideFromScreenShare": hideFromScreenShare])
        let msg = hideFromScreenShare
            ? "🛡️ 已开启录屏/共享屏幕防社死隐身（你自己仍可见）"
            : "👀 已关闭录屏隐身（现在录屏和共享屏幕都能看到梵醺儿啦）"
        postDaemon(path: "event", payload: ["type": "bubble", "text": msg, "tone": "normal", "durationMs": 3600])
    }

    @objc func actionStartPresetTimer(_ sender: NSMenuItem) {
        guard let info = sender.representedObject as? [String: Any],
              let seconds = info["seconds"] as? Int else { return }
        let label = (info["label"] as? String) ?? "倒计时"
        postDaemon(path: "timer", payload: ["action": "start", "seconds": seconds, "label": label])
    }

    @objc func actionCustomTimer() {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = "⏱ 新建气泡倒计时"
        alert.informativeText = "输入时长（如 15m / 90s / 1h）和备注："
        alert.addButton(withTitle: "开始计时")
        alert.addButton(withTitle: "取消")

        let stack = NSView(frame: NSRect(x: 0, y: 0, width: 260, height: 58))
        let durField = NSTextField(frame: NSRect(x: 0, y: 32, width: 110, height: 24))
        durField.placeholderString = "如 15m"
        durField.stringValue = "15m"
        let labelField = NSTextField(frame: NSRect(x: 118, y: 32, width: 142, height: 24))
        labelField.placeholderString = "备注（可选）"
        labelField.stringValue = "取外卖"
        let hint = NSTextField(labelWithString: "支持秒(s)、分(m)、时(h)，纯数字默认分钟")
        hint.frame = NSRect(x: 0, y: 6, width: 260, height: 18)
        hint.font = NSFont.systemFont(ofSize: 11)
        hint.textColor = .secondaryLabelColor
        stack.addSubview(durField)
        stack.addSubview(labelField)
        stack.addSubview(hint)
        alert.accessoryView = stack

        let resp = alert.runModal()
        guard resp == .alertFirstButtonReturn else { return }
        let raw = durField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let label = labelField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        var sec = 0
        if raw.hasSuffix("h"), let n = Double(raw.dropLast()) {
            sec = Int(round(n * 3600))
        } else if raw.hasSuffix("m"), let n = Double(raw.dropLast()) {
            sec = Int(round(n * 60))
        } else if raw.hasSuffix("s"), let n = Double(raw.dropLast()) {
            sec = Int(round(n))
        } else if let n = Double(raw) {
            sec = Int(round(n * 60))
        }
        guard sec > 0 else { return }
        postDaemon(path: "timer", payload: [
            "action": "start",
            "seconds": sec,
            "label": label.isEmpty ? "倒计时" : label
        ])
    }

    @objc func actionCancelTimer() {
        postDaemon(path: "timer", payload: ["action": "cancel"])
    }

    @objc func actionMusicPlayPause() {
        postDaemon(path: "music/control", payload: ["action": "playpause"])
    }

    @objc func actionMusicNext() {
        postDaemon(path: "music/control", payload: ["action": "next"])
    }

    @objc func actionMusicToggle() {
        postDaemon(path: "event", payload: ["type": "music_toggle", "source": "menu"])
    }

    @objc func actionRequestAX() {
        if AXIsProcessTrusted() {
            pushAXStatusToSettings()
            return
        }
        NSApp.activate(ignoringOtherApps: true)
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        let trustedNow = AXIsProcessTrustedWithOptions(opts)
        if !trustedNow {
            // Trigger an actual AX read so macOS TCC registers FanSoule.app into the Accessibility list
            var ref: AnyObject?
            _ = AXUIElementCopyAttributeValue(AXUIElementCreateSystemWide(), kAXFocusedUIElementAttribute as CFString, &ref)
            // Also jump straight to System Settings -> Privacy & Security -> Accessibility
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                if !AXIsProcessTrusted(),
                   let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
                    NSWorkspace.shared.open(url)
                }
            }
        }
        pushAXStatusToSettings()
        startAXPolling()
    }

    @objc func actionRevealApp() {
        NSWorkspace.shared.activateFileViewerSelecting([Bundle.main.bundleURL])
    }

    @objc func toggleHide() {
        isHiddenPet.toggle()
        if isHiddenPet {
            panel.orderOut(nil)
        } else {
            if !isAutoHiddenForFullscreen {
                panel.orderFrontRegardless()
            }
            updateWindowPosition(force: true)
        }
        updateHideMenuTitle()
    }

    @objc func reloadUI() {
        loadWebView()
    }

    func pushAudioStatusToSettings() {
        settingsWebView?.evaluateJavaScript("window.__fanAudioStatus && window.__fanAudioStatus('\(audioMeterStatus)');", completionHandler: nil)
    }

    func setAudioMeterActive(_ playing: Bool) {
        audioStopTimer?.invalidate()
        audioStopTimer = nil
        if playing {
            if audioMeter == nil {
                audioMeter = SystemAudioMeter(
                    onReading: { [weak self] level, bass, beat, b0, b1, b2 in
                        guard let self = self, !self.isHiddenPet, !self.isAutoHiddenForFullscreen else { return }
                        let js = String(
                            format: "window.__fanAudioMeter && window.__fanAudioMeter(%.3f, %.3f, %.3f, %.3f, %.3f, %.3f);",
                            level, bass, beat, b0, b1, b2
                        )
                        self.webView.evaluateJavaScript(js, completionHandler: nil)
                    },
                    onStatus: { [weak self] st in
                        self?.audioMeterStatus = st
                        self?.pushAudioStatusToSettings()
                    }
                )
            }
            audioMeter?.start()
        } else {
            audioStopTimer = Timer.scheduledTimer(withTimeInterval: 3.5, repeats: false) { [weak self] _ in
                self?.audioMeter?.stop()
                self?.audioMeterStatus = "idle"
                self?.pushAudioStatusToSettings()
            }
        }
    }

    @objc func quitApp() {
        audioMeter?.stop()
        stopManagedDaemon()
        NSApp.terminate(nil)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
