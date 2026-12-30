/** What holds the pipeline pass, as the screens word it. */
export enum WaitReasonCategory {
    None = 'none',
    Retrying = 'retrying',
    CoolingDown = 'cooling-down',
    WaitingForCharge = 'waiting-for-charge',
    Other = 'other',
}
