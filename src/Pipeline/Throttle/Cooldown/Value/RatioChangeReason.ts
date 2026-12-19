/** RatioChangeReason - why the AIMD ratio adjuster moved the cooldown ratio: a brake
 * (fast increase) or a promotion (slow decrease after stable jobs). */
export enum RatioChangeReason {
    ThermalRise = 'thermal_rise',
    DeviceCooled = 'device_cooled',
    HeadroomStrain = 'headroom_strain',
    PowerSaver = 'power_saver',
    RtfDrift = 'rtf_drift',
    StablePromotion = 'stable_promotion',
}
