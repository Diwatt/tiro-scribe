#if DEBUG
import Foundation

/**
 * The real-time cadence of one synthetic replay (debug builds only): the
 * wall-clock timeline of the capture divided by playbackSpeed (1.0 = real
 * time, 10.0 = ten times faster). waitUntilDue sleeps until the read at the
 * given position falls due, exactly like a blocking AudioRecord read;
 * waitOneBufferDuration parks an exhausted replay one buffer's worth of
 * timeline between reads instead of spinning (isomorphic with Android
 * SyntheticCapturePacer).
 */
internal final class SyntheticCapturePacer {
  private static let bytesPerSecond = 32_000.0
  internal static let minPlaybackSpeed = 0.1

  private let playbackSpeed: Double
  private var anchorNanos: UInt64 = 0
  private var baselinePosition: UInt64 = 0

  internal init(playbackSpeed: Double) {
    self.playbackSpeed = playbackSpeed
  }

  /** Anchors the wall clock at the position the replay (re)starts from. */
  internal func restartFrom(position: UInt64) {
    anchorNanos = DispatchTime.now().uptimeNanoseconds
    baselinePosition = position
  }

  internal func waitUntilDue(position: UInt64) {
    if anchorNanos == 0 {
      restartFrom(position: position)

      return
    }

    let elapsedIntoReplay = position >= baselinePosition ? position - baselinePosition : 0
    let deadlineNanos = anchorNanos &+ UInt64((Double(elapsedIntoReplay) * 1_000_000_000.0) / effectiveBytesPerSecond())
    let nowNanos = DispatchTime.now().uptimeNanoseconds
    let sleepNanos = deadlineNanos > nowNanos ? deadlineNanos - nowNanos : 0
    if sleepNanos > 0 {
      Thread.sleep(forTimeInterval: Double(sleepNanos) / 1_000_000_000.0)
    }
  }

  internal func waitOneBufferDuration(bufferLength: Int) {
    if anchorNanos == 0 {
      return
    }
    let idleSeconds = Double(bufferLength) / effectiveBytesPerSecond()
    Thread.sleep(forTimeInterval: max(idleSeconds, 0.001))
  }

  private func effectiveBytesPerSecond() -> Double {
    return SyntheticCapturePacer.bytesPerSecond * max(playbackSpeed, SyntheticCapturePacer.minPlaybackSpeed)
  }
}
#endif
