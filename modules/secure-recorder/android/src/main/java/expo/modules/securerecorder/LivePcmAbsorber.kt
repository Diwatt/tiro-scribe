package expo.modules.securerecorder

import java.util.ArrayDeque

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
internal class LivePcmAbsorber(private val maxPendingBytes: Int = LivePcmAbsorber.MAX_PENDING_BYTES) {

  internal class Item(
    internal val isGap: Boolean,
    internal val startSample: Long,
    internal val data: ByteArray,
    internal val nbSamples: Int,
  )

  private val lock = Any()
  private val queue = ArrayDeque<Item>()

  private var pendingBytes = 0
  private var consumedSamples = 0L
  private var active = false
  private var ended = false

  internal fun activate() {
    synchronized(lock) {
      active = true
    }
  }

  /** Stops queueing lots and drops the pending ones: the consumer walked away. */
  internal fun deactivate() {
    synchronized(lock) {
      active = false
      clearLocked()
    }
  }

  /** The session finished: the pending lots stay readable for the final pull,
   * no new lot can arrive. */
  internal fun markEnded() {
    synchronized(lock) {
      active = false
      ended = true
    }
  }

  internal fun dispose() {
    synchronized(lock) {
      active = false
      ended = true
      clearLocked()
    }
  }

  /** A fresh capture restarts at sample zero: counters and queue clear, the
   * active state is kept. */
  internal fun reset() {
    synchronized(lock) {
      consumedSamples = 0L
      ended = false
      clearLocked()
    }
  }

  internal fun getConsumedSamples(): Long {
    synchronized(lock) {
      return consumedSamples
    }
  }

  internal fun isEnded(): Boolean {
    synchronized(lock) {
      return ended
    }
  }

  /** The Pipeline hands every capture lot here before the encrypted write;
   * this never blocks, whatever the queue state. */
  internal fun absorb(bytes: ByteArray) {
    synchronized(lock) {
      val startSample = consumedSamples
      consumedSamples += bytes.size / BYTES_PER_SAMPLE
      if (!active || ended) {
        return
      }
      if (pendingBytes + bytes.size > maxPendingBytes) {
        appendGapLocked(startSample, bytes.size / BYTES_PER_SAMPLE)
        return
      }
      queue.addLast(Item(isGap = false, startSample = startSample, data = bytes, nbSamples = bytes.size / BYTES_PER_SAMPLE))
      pendingBytes += bytes.size
    }
  }

  /** The JS consumer pulls one queued item; null when the queue is empty. */
  internal fun take(): Item? {
    synchronized(lock) {
      val item = queue.pollFirst() ?: return null
      pendingBytes -= item.data.size
      return item
    }
  }

  private fun appendGapLocked(startSample: Long, nbSamples: Int) {
    val last = queue.peekLast()
    if (last != null && last.isGap) {
      queue.removeLast()
      queue.addLast(Item(isGap = true, startSample = last.startSample, data = ByteArray(0), nbSamples = last.nbSamples + nbSamples))
      return
    }
    queue.addLast(Item(isGap = true, startSample = startSample, data = ByteArray(0), nbSamples = nbSamples))
  }

  private fun clearLocked() {
    queue.clear()
    pendingBytes = 0
  }

  companion object {
    /** ~8 s of capture at 16 kHz mono 16-bit: the consumer lag the queue
     * absorbs before gaps start being marked. */
    internal const val MAX_PENDING_BYTES = 262_144

    internal const val BYTES_PER_SAMPLE = 2
  }
}
