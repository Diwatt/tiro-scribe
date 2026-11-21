#if DEBUG
import Foundation

/**
 * The shared byte position of one synthetic replay (debug builds only): a
 * pause keeps the position, an explicit rewind restarts the replay from the
 * beginning (isomorphic with Android SyntheticPlayhead).
 */
internal final class SyntheticPlayhead {
  private let lock = NSLock()
  private var positionStorage: UInt64 = 0

  internal var position: UInt64 {
    lock.lock()
    defer {
      lock.unlock()
    }

    return positionStorage
  }

  internal func moveForward(by bytes: Int) {
    lock.lock()
    defer {
      lock.unlock()
    }
    positionStorage += UInt64(bytes)
  }

  internal func rewind() {
    lock.lock()
    defer {
      lock.unlock()
    }
    positionStorage = 0
  }
}
#endif
