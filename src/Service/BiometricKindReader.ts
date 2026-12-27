import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { Container } from '@/Core/Container';
import { BiometricKind } from '@/Screen/Display/Start/BiometricKind';

/**
 * BiometricKindReader - which biometric family names the unlock button:
 * Face ID or Touch ID on iPhone, Touch ID on iPad, generic biometrics elsewhere.
 */
export class BiometricKindReader {
    private static readonly TOUCH_ID_IPHONE_PATTERN = /^iphone\s*(?:5|6|7|8)/i;
    private static readonly SE_PATTERN = /\bse\b/i;

    public read(): BiometricKind {
        if (Platform.OS !== 'ios') {
            return BiometricKind.Biometrics;
        }
        const modelName = Device.modelName;
        if (modelName === null || modelName.trim().length === 0) {
            return BiometricKind.Biometrics;
        }

        return BiometricKindReader.isTouchIdModel(modelName) ? BiometricKind.TouchId : BiometricKind.FaceId;
    }

    /** Older iPhones (5 to 8, SE) and iPads carry Touch ID; recent iPhones carry Face ID. */
    public static isTouchIdModel(modelName: string): boolean {
        const normalized = modelName.trim();
        if (/^ipad/i.test(normalized)) {
            return true;
        }

        return (
            BiometricKindReader.TOUCH_ID_IPHONE_PATTERN.test(normalized) ||
            BiometricKindReader.SE_PATTERN.test(normalized)
        );
    }
}

Container.register(BiometricKindReader, () => new BiometricKindReader());
