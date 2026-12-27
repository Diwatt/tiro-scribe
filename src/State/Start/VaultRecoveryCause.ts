/** Why the vault recovery screen is shown: an interrupted setup (an incomplete
 * vault) or a complete vault that fails to open at boot or unlock. */
export enum VaultRecoveryCause {
    InterruptedSetup = 'interrupted-setup',
    WontOpen = 'wont-open',
}
