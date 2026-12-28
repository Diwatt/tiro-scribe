import Foundation
import UIKit

/**
 * VoiceLevelEmitter - forwards the microphone level to the module only while
 * the app is in the foreground; backgrounding silences the event without
 * touching the encrypted capture.
 */
internal final class VoiceLevelEmitter {
  private let onLevelDbfs: (Double) -> Void
  private let foregroundLock = NSLock()
  private var isForeground = true
  private var lifecycleObservers: [NSObjectProtocol] = []

  internal init(onLevelDbfs: @escaping (Double) -> Void) {
    self.onLevelDbfs = onLevelDbfs
  }

  internal func startObserving() {
    guard lifecycleObservers.isEmpty else { return }
    let center = NotificationCenter.default
    lifecycleObservers.append(center.addObserver(
      forName: UIApplication.didBecomeActiveNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in self?.setForeground(true) })
    lifecycleObservers.append(center.addObserver(
      forName: UIApplication.willResignActiveNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in self?.setForeground(false) })
  }

  internal func stopObserving() {
    let center = NotificationCenter.default
    for observer in lifecycleObservers {
      center.removeObserver(observer)
    }
    lifecycleObservers = []
  }

  internal func emit(levelDbfs: Double) {
    guard isEmissionEnabled() else { return }
    onLevelDbfs(levelDbfs)
  }

  private func setForeground(_ value: Bool) {
    foregroundLock.lock()
    isForeground = value
    foregroundLock.unlock()
  }

  private func isEmissionEnabled() -> Bool {
    foregroundLock.lock()
    defer { foregroundLock.unlock() }
    return isForeground
  }
}
