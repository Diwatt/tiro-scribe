import { Platform } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { MinimumHardwareVerifier } from './MinimumHardwareVerifier';

/** Native platforms we run hardware checks for. RN Platform.OS and expo-device (Device.osName) use strings only; no OS enum. */
const NATIVE_OS_VALUES = ['ios', 'android'] as const;
type NativeOs = (typeof NATIVE_OS_VALUES)[number];

const NATIVE_OS: readonly NativeOs[] = [...NATIVE_OS_VALUES];

export interface PlatformMinimum {
    minRamGigabytes: number;
    minSemver: string;
}

export interface CompatibilityMatrix {
    ios: PlatformMinimum;
    android: PlatformMinimum;
}

export const DEFAULT_MATRIX: CompatibilityMatrix = {
    ios: { minRamGigabytes: 1.5, minSemver: '12.0.0' },
    android: { minRamGigabytes: 1.5, minSemver: '9.0.0' },
};

/**
 * DeviceCompatibilityVerifier – Compatibility matrix (min RAM, min OS version per platform) and hardware check.
 * Runs hardware compatibility only on native (ios/android); other platforms skip the check.
 *
 * RAM rationale (InferenceManager: Whisper medium int8 + NER + speaker): ~1 + 0.5 + 0.3 + 1.5 GB headroom.
 * Defaults: iOS 1.5 GB / 12.0, Android 1.5 GB / 9.0 (see DEFAULT_MATRIX). 64-bit required; no CPU core check.
 */
export class DeviceCompatibilityVerifier {
    // --- public ---

    private activeVerifier: MinimumHardwareVerifier | null = null;

    public constructor(
        private readonly matrix: CompatibilityMatrix = DEFAULT_MATRIX,
        private readonly logger: AppLogger,
    ) {}

    // --- private ---

    /** Returns true if not ios/android (skip check), or if the platform verifier.isCompatible(). */
    public isCompatible(): boolean {
        const platform = Platform.OS;
        if (!NATIVE_OS.includes(platform as NativeOs)) {
            return true;
        }
        return this.getActiveVerifier(platform as NativeOs).isCompatible();
    }

    private getActiveVerifier(platform: NativeOs): MinimumHardwareVerifier {
        if (this.activeVerifier == null) {
            const requirements = this.matrix[platform];
            this.activeVerifier = new MinimumHardwareVerifier(
                this.logger,
                requirements.minRamGigabytes,
                requirements.minSemver,
            );
        }
        return this.activeVerifier;
    }
}

Container.register(
    DeviceCompatibilityVerifier,
    () => new DeviceCompatibilityVerifier(DEFAULT_MATRIX, Container.get(AppLogger)),
);
