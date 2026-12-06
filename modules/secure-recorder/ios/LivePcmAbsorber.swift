import Foundation

/**
 * LivePcmAbsorber - absorbs the pace gap between the capture and its live
 * consumer: the Pipeline hands every plaintext lot to it before the encrypted
 * write, the JS consumer pulls the queued lots
 * through readLivePcmChunk(). The absorber never blocks or back-pressures the
 * encrypted write: a full queue turns the arriving lot into a gap marker the
 * consumer replays from the encrypted recording later. The sample counter runs
 * from the session's first capture sample whether the absorber is active or
 * not, so a consumer opening the stream mid-capture lands on the same absolute
 * timeline as the encrypted file.
 */
final class LivePcmAbsorber {

  struct Item {
    let isGap: Bool
    let startSample: Int64
    let data: Data
    let nbSamples: Int
  }

  private let lock = NSLock()
  private var queue: [Item] = []

  private var pendingBytes = 0
  private var consumedSamples: Int64 = 0
  private var active = false
  private var ended = false

  private let maxPendingBytes: Int

  internal init(maxPendingBytes: Int = LivePcmAbsorber.MAX_PENDING_BYTES) {
    self.maxPendingBytes = maxPendingBytes
  }

  internal func activate() {
    lock.lock()
    defer { lock.unlock() }
    active = true
  }

  /** Stops queueing lots and drops the pending ones: the consumer walked away. */
  internal func deactivate() {
    lock.lock()
    defer { lock.unlock() }
    active = false
    clearLocked()
  }

  /** The session finished: the pending lots stay readable for the final pull,
   * no new lot can arrive. */
  internal func markEnded() {
    lock.lock()
    defer { lock.unlock() }
    active = false
    ended = true
  }

  internal func dispose() {
    lock.lock()
    defer { lock.unlock() }
    active = false
    ended = true
    clearLocked()
  }

  /** A fresh capture restarts at sample zero: counters and queue clear, the
   * active state is kept. */
  internal func reset() {
    lock.lock()
    defer { lock.unlock() }
    consumedSamples = 0
    ended = false
    clearLocked()
  }

  internal func getConsumedSamples() -> Int64 {
    lock.lock()
    defer { lock.unlock() }
    return consumedSamples
  }

  internal func isEnded() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return ended
  }

  /** The Pipeline hands every capture lot here before the encrypted write;
   * this never blocks, whatever the queue state. */
  internal func absorb(bytes: Data) {
    lock.lock()
    defer { lock.unlock() }
    let startSample = consumedSamples
    consumedSamples += Int64(bytes.count / LivePcmAbsorber.BYTES_PER_SAMPLE)
    guard active, !ended else {
      return
    }
    if pendingBytes + bytes.count > maxPendingBytes {
      appendGapLocked(startSample: startSample, nbSamples: bytes.count / LivePcmAbsorber.BYTES_PER_SAMPLE)
      return
    }
    queue.append(Item(isGap: false, startSample: startSample, data: bytes, nbSamples: bytes.count / LivePcmAbsorber.BYTES_PER_SAMPLE))
    pendingBytes += bytes.count
  }

  /** The JS consumer pulls one queued item; nil when the queue is empty. */
  internal func take() -> Item? {
    lock.lock()
    defer { lock.unlock() }
    guard !queue.isEmpty else {
      return nil
    }
    let item = queue.removeFirst()
    pendingBytes -= item.data.count
    return item
  }

  private func appendGapLocked(startSample: Int64, nbSamples: Int) {
    if let last = queue.last, last.isGap {
      queue.removeLast()
      queue.append(Item(isGap: true, startSample: last.startSample, data: Data(), nbSamples: last.nbSamples + nbSamples))
      return
    }
    queue.append(Item(isGap: true, startSample: startSample, data: Data(), nbSamples: nbSamples))
  }

  private func clearLocked() {
    queue.removeAll()
    pendingBytes = 0
  }

  /** ~8 s of capture at 16 kHz mono 16-bit: the consumer lag the queue
   * absorbs before gaps start being marked. */
  internal static let MAX_PENDING_BYTES = 262_144

  internal static let BYTES_PER_SAMPLE = 2
}
