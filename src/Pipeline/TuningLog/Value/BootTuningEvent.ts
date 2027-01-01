import * as Device from 'expo-device';
import type { CooldownCalibration } from '@/Entity/CooldownCalibration';

/** BootTuningEvent - the boot line of the tuning log: the device identity
 * and the learned profile loaded with it (null on a fresh install). */
export class BootTuningEvent {
    public readonly type = 'boot';

    public constructor(
        public readonly modelId: string,
        public readonly platform: string,
        public readonly osVersion: string,
        public readonly totalMemoryMb: number | null,
        public readonly isLowRamDevice: boolean | null,
        public readonly loadedCalibration: CooldownCalibration | null,
    ) {}

    /** The boot line of one boot: the device identity read from the platform,
     * the memory reading and the calibration loaded with it (null on a fresh
     * install). */
    public static create(
        totalMemoryMb: number | null,
        isLowRamDevice: boolean | null,
        loadedCalibration: CooldownCalibration | null,
    ): BootTuningEvent {
        return new BootTuningEvent(
            Device.modelId ?? Device.modelName ?? '',
            Device.osName ?? '',
            Device.osVersion ?? '',
            totalMemoryMb,
            isLowRamDevice,
            loadedCalibration,
        );
    }
}
