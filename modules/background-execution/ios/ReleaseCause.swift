/**
 * ReleaseCause - the cause and reason vocabulary of the grant release, the
 * isomorphic match of Kotlin ReleaseCause.kt and src/ReleaseCause.ts.
 */
public final class ReleaseCause {
    public static let releasedByApp = "released_by_app"
    public static let releasedBySystem = "released_by_system"
}

public final class ReleaseReason {
    public static let queueEmpty = "queue_empty"
    public static let expired = "expired"
}
