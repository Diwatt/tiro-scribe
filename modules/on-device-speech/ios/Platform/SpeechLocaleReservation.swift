import Foundation
import Speech

/** Holds the locale reservation of one run: the analyzer keeps the language
 * pack in use while it feeds, and the reservation is released on every exit
 * path. */
@available(iOS 26, *)
internal final class SpeechLocaleReservation: @unchecked Sendable {
  private var locale: Locale?

  internal func release() {
    guard let reserved = locale else {
      return
    }
    locale = nil
    Task {
      _ = await AssetInventory.release(reservedLocale: reserved)
    }
  }

  internal func reserve(locale: Locale) async {
    guard self.locale == nil else {
      return
    }
    _ = try? await AssetInventory.reserve(locale: locale)
    self.locale = locale
  }
}
