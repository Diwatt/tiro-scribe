/**
 * RecoveryStatus - how the capture of an encounter ended when the boot
 * recovery took a crash-cut session over. Interrupted means the encrypted
 * stream carries no flagged terminator: the file stops where the crash
 * stopped it. A clean ending stays null - the encounter sheet states an interruption,
 * it never states normality.
 */
export enum RecoveryStatus {
    Interrupted = 'interrupted',
}
