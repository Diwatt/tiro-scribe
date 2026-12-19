/** What ended a wait: the planned delay expired or the awaited event fired. */
export enum WaitTrigger {
    Delay = 'delay',
    Event = 'event',
}
