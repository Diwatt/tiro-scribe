/**
 * RecoveryStatus - how the capture of an encounter ended when boot recovery took a
 * crash-cut session over. Interrupted means the encrypted stream carries no flagged
 * terminator; a clean ending stays null.
 */
export enum RecoveryStatus {
    Interrupted = 'interrupted',
}
