import Foundation

/**
 * The timer of the thermal poller: set() starts a repeating tick, clear()
 * stops it.
 *
 * Only one production implementation exists (DispatchPollTimer) - the protocol
 * is still required because Swift can only substitute a test fake through an
 * abstraction, and the polling tests need a fake timer that fires on demand.
 * Naming follows the TypeScript vocabulary: set/clear, like
 * setInterval/clearInterval.
 */
protocol PollTimer {
    func set(intervalMs: Int, onTick: @escaping () -> Void)

    func clear()
}
