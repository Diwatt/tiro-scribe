package expo.modules.securerecorder.synthetic

import java.util.concurrent.atomic.AtomicLong

/**
 * The shared byte position of one synthetic replay (dev-only tool): a pause
 * keeps the position, an explicit rewind restarts the replay from the
 * beginning.
 */
internal class SyntheticPlayhead {
  private val positionBytes = AtomicLong(0L)

  internal val position: Long
    get() = positionBytes.get()

  internal fun moveForward(bytes: Int) {
    positionBytes.addAndGet(bytes.toLong())
  }

  internal fun rewind() {
    positionBytes.set(0L)
  }
}
