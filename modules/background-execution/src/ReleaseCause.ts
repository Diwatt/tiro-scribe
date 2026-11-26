/** The release causes JavaScript sees: the app handed the grant back, or the
 * system took it (media-processing deadline on Android, expiration on iOS).
 * The reasons behind the system cause are the media-processing timeout, the
 * system stopping the service, and the iOS expiration. The pipeline reacts
 * the same way in every case; the cause rides the logs and metrics.jsonl
 * only. */
export enum ReleaseCause {
    ReleasedByApp = 'released_by_app',
    ReleasedBySystem = 'released_by_system',
}
