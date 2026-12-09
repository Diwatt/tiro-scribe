/** Stable error codes shared with the native side, identical on both platforms. */
export enum SpeechErrorCode {
    AssetNotInstalled = 'ASSET_NOT_INSTALLED',
    EngineFailed = 'ENGINE_FAILED',
    FeedFailed = 'FEED_FAILED',
    ResultsFailed = 'RESULTS_FAILED',
    SessionBusy = 'SESSION_BUSY',
    SessionNotRunning = 'SESSION_NOT_RUNNING',
    UnsupportedDevice = 'UNSUPPORTED_DEVICE',
    UnsupportedFile = 'UNSUPPORTED_FILE',
}
