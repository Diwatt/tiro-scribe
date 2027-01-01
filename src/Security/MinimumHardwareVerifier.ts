import * as Device from 'expo-device';
import { DeviceType } from 'expo-device';
import semver from 'semver';
import type { AppLogger } from '@/Core/AppLogger';
import { HardwareVerifierException } from '../Exception';

/**
 * MinimumHardwareVerifier - checks the current device against the constructor's
 * min RAM and min OS version; an incompatible device is rejected on launch and
 * the app shows "Device Incompatible". Uses Device.osVersion (semver),
 * totalMemory, deviceType (PHONE/TABLET) and supportedCpuArchitectures (64-bit).
 */
export class MinimumHardwareVerifier {
    // --- public ---

    private readonly minRamBytes: number;

    private readonly minSemverCoerced: semver.SemVer;

    // --- private ---

    public constructor(
        private readonly logger: AppLogger,
        minRamGigabytes: number,
        minVersion: string,
    ) {
        this.minRamBytes = minRamGigabytes * 1024 ** 3;
        this.minSemverCoerced = this.validateVersion(minVersion);
    }
    /** Returns true if current device meets the constructor mins. */
    public isCompatible(): boolean {
        if (!this.isPhoneOrTablet()) {
            return false;
        }
        if (!this.is64Bit()) {
            return false;
        }
        const platformLabel = Device.osName ?? 'device';
        return (
            this.hasMinOsVersion(Device.osVersion, this.minSemverCoerced, platformLabel) &&
            this.hasEnoughRam(this.minRamBytes)
        );
    }

    /** True if Device.totalMemory >= minRamBytes. */
    private hasEnoughRam(minRamBytes: number): boolean {
        const total = Device.totalMemory;
        if (total != null && total < minRamBytes) {
            this.logger.warn('[MinimumHardwareVerifier] RAM below threshold', { totalMemory: total });
            return false;
        }
        return true;
    }

    /** True if osVersion (semver) >= coercedMin. */
    private hasMinOsVersion(
        osVersion: string | null | undefined,
        coercedMin: semver.SemVer,
        platformLabel: string,
    ): boolean {
        const actual = (osVersion ?? '').trim();
        const isParseableActual = !!semver.coerce(actual);
        if (!actual || !isParseableActual) {
            this.logger.warn(`[MinimumHardwareVerifier] ${platformLabel} OS version unavailable or unparseable`, {
                osName: Device.osName,
                osVersion: osVersion ?? null,
            });
            return false;
        }
        const coercedActual = semver.coerce(actual);
        if (!coercedActual) {
            this.logger.warn(`[MinimumHardwareVerifier] ${platformLabel} OS version unavailable or unparseable`, {
                osName: Device.osName,
                osVersion: osVersion ?? null,
            });
            return false;
        }
        if (!semver.gte(coercedActual, coercedMin)) {
            this.logger.warn(`[MinimumHardwareVerifier] ${platformLabel} OS below minimum version`, {
                osName: Device.osName,
                osVersion: actual,
                required: coercedMin.version,
            });
            return false;
        }
        return true;
    }

    /** True if Device.supportedCpuArchitectures includes 64-bit (arm64 / x86_64). */
    private is64Bit(): boolean {
        const archs = Device.supportedCpuArchitectures ?? [];
        const has = archs.some(
            (a) => (a?.toLowerCase().includes('arm64') ?? false) || (a?.toLowerCase().includes('x86_64') ?? false),
        );
        if (archs.length > 0 && !has) {
            this.logger.warn('[MinimumHardwareVerifier] No 64-bit CPU (arm64/x86_64)', { supportedCpuArchitectures: archs });
            return false;
        }
        return true;
    }

    /** True if Device.deviceType is PHONE or TABLET. */
    private isPhoneOrTablet(): boolean {
        const type = Device.deviceType;
        if (type != null && type !== DeviceType.PHONE && type !== DeviceType.TABLET) {
            this.logger.warn('[MinimumHardwareVerifier] Device type not supported', { deviceType: type });
            return false;
        }
        return true;
    }

    private validateVersion(minVersion: string): semver.SemVer {
        if (!minVersion || typeof minVersion !== 'string') {
            throw new HardwareVerifierException(
                `minSemver is not a valid string: "${minVersion}"`,
                HardwareVerifierException.invalidMinVersion,
                undefined,
                {
                    minSemver: minVersion,
                },
            );
        }

        const coerced = semver.coerce(minVersion.trim());
        if (!coerced) {
            this.logger.error('[MinimumHardwareVerifier] Failed to parse minVersion', {
                minVersion,
            });
            throw new HardwareVerifierException(
                `minSemver is not parseable: "${minVersion}"`,
                HardwareVerifierException.invalidMinVersion,
                undefined,
                {
                    minSemver: minVersion,
                },
            );
        }
        return coerced;
    }
}
