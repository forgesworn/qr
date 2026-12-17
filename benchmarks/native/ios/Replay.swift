import SwiftUI
import os.signpost

private let modes = ["Original RGBA", "Current RGBA", "Original Y", "Current Y", "Adaptive Y"]
private let log = OSLog(subsystem: "dev.forgesworn.qr.replay", category: .pointsOfInterest)

private func replay(_ mode: Int) -> String {
    let handle = qr_new()
    defer { qr_free(handle) }
    for i in 0..<60 {
        guard qr_step(handle, UInt32(mode), UInt32(i)) >= 0 else { return "Warm-up failed" }
    }
    let count = 600
    var times = [Double]()
    times.reserveCapacity(count)
    var correct = 0, wrong = 0, late = 0
    let thermal = ProcessInfo.processInfo.thermalState.rawValue
    let id = OSSignpostID(log: log)
    os_signpost(.begin, log: log, name: "QR Replay", signpostID: id, "mode %d", mode)
    let start = ProcessInfo.processInfo.systemUptime
    for i in 0..<count {
        let before = ProcessInfo.processInfo.systemUptime
        let result = qr_step(handle, UInt32(mode), UInt32(i))
        let after = ProcessInfo.processInfo.systemUptime
        times.append((after - before) * 1000)
        if result < 0 { wrong += 1 }
        if result > 0 { correct += 1 }
        let remaining = start + Double(i + 1) / 30 - after
        if remaining > 0 { Thread.sleep(forTimeInterval: remaining) } else { late += 1 }
    }
    let seconds = ProcessInfo.processInfo.systemUptime - start
    os_signpost(.end, log: log, name: "QR Replay", signpostID: id, "correct %d errors %d", correct, wrong)
    let last = ProcessInfo.processInfo.thermalState.rawValue
    times.sort()
    let stats = String(format: "%.2f s · median %.3f ms · p95 %.3f ms", seconds, times[count/2], times[count*95/100-1])
    let valid = wrong == 0 && correct == 400 && thermal == 0 && last == 0
    let verdict = valid ? "Completed" : "Discard run"
    return """
    \(verdict) · \(modes[mode])
    \(stats)
    \(correct)/400 reads · \(wrong) errors · \(late) late frames
    Thermal state \(thermal) → \(last)
    """
}

@main
struct ReplayApp: App {
    @Environment(\.scenePhase) private var phase
    @State private var mode = 0
    @State private var running = false
    @State private var interrupted = false
    @State private var report = "Ready"
    var body: some Scene {
        WindowGroup {
            VStack(alignment: .leading, spacing: 22) {
                Text("QR replay").font(.largeTitle.bold())
                Text("600 synthetic frames at 30 fps. Each run takes about 20 seconds. Keep this screen open.")
                    .foregroundStyle(.secondary)
                Picker("Decoder", selection: $mode) {
                    ForEach(modes.indices, id: \.self) { i in Text(modes[i]).tag(i) }
                }.pickerStyle(.inline).disabled(running)
                Button(running ? "Running…" : "Start replay") {
                    let selected = mode
                    running = true
                    interrupted = false
                    report = "Measuring"
                    DispatchQueue.global(qos: .userInitiated).async {
                        let result = replay(selected)
                        DispatchQueue.main.async {
                            report = interrupted ? "Discard interrupted run" : result
                            running = false
                        }
                    }
                }.buttonStyle(.borderedProminent).disabled(running)
                Text(report).font(.callout.monospacedDigit()).textSelection(.enabled)
                Spacer()
            }
            .padding()
            .onChange(of: phase) { newPhase in
                if running && newPhase != .active { interrupted = true }
            }
        }
    }
}
