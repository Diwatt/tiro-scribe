import Foundation

/**
 * GCD-backed PollTimer (DispatchSourceTimer on the main queue). Named after
 * its technology, as system implementations are in TypeScript (NodeClock,
 * BrowserClock); the domain name is the PollTimer protocol.
 */
class DispatchPollTimer: PollTimer {
    private var timer: DispatchSourceTimer?

    func set(intervalMs: Int, onTick: @escaping () -> Void) {
        clear()
        let sourceTimer = DispatchSource.makeTimerSource(queue: .main)
        sourceTimer.schedule(deadline: .now() + .milliseconds(intervalMs), repeating: .milliseconds(intervalMs))
        sourceTimer.setEventHandler(handler: onTick)
        sourceTimer.resume()
        timer = sourceTimer
    }

    func clear() {
        timer?.cancel()
        timer = nil
    }
}
