/** Unified download status enum for all layers (UI, service, database) */
export enum DownloadState {
    Pending = 'pending',
    Downloading = 'downloading',
    Paused = 'paused',
    Completed = 'completed',
    Failed = 'failed',
    Cancelled = 'cancelled',
}
