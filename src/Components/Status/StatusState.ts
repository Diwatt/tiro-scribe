/**
 * Canonical list of status states used by Status components.
 * The theme mapping lives in `src/theme/AppTheme.ts`, single source of truth for the
 * themed `StatusPalette` of each state.
 */
export enum StatusState {
    Ready = 'ready',
    Processing = 'processing',
    BatchWaiting = 'batch_waiting',
    Installer = 'setup',
    Error = 'error',
    Warning = 'warning',
}