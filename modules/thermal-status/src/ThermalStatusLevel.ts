/**
 * Thermal status levels shared by every platform. The numeric values are the
 * level codes: the Android PowerManager status codes
 * (PowerManager.THERMAL_STATUS_*) are used verbatim, and iOS thermal states
 * are mapped onto them by the native module (ThermalLevelMapper on iOS).
 * Shutdown only ever arrives from Android.
 */
export enum ThermalStatusLevel {
    Nominal = 0,
    Light = 1,
    Moderate = 2,
    Severe = 3,
    Critical = 4,
    Shutdown = 5,
}
