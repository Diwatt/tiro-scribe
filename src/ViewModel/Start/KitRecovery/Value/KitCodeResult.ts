/** State of one recovery-code verification attempt on the kit code screen. */
export enum KitCodeResult {
    Idle = 'idle',
    Verifying = 'verifying',
    Refused = 'refused',
    Unreadable = 'unreadable',
}
