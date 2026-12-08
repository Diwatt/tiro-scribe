/** What ended the last cooling wait: the native thermal event or the probe
 * delay expiring - the observable of the probe's convergence. */
export enum CoolingWakeSource {
    ThermalEvent = 'thermal-event',
    ProbeTimeout = 'probe-timeout',
}
