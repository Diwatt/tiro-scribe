import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { Container } from '@/Core/Container';
import { BiometricKind } from '@/Screen/Display/Start/BiometricKind';

/**
 * BiometricKindReader - which biometric family names the unlock button:
 * Face ID or Touch ID on iPhone, Touch ID or Face ID on iPad read from its
 * hardware identifier, generic biometrics elsewhere.
 */
export class BiometricKindReader {
    private static readonly TOUCH_ID_IPHONE_PATTERN = /^iphone\s*(?:5|6|7|8)/i;
    private static readonly SE_PATTERN = /\bse\b/i;
    /** iPad hardware identifiers (Device.modelId) of the Face ID iPad Pro
     * generations: every iPad8,x and the Pro minor ranges from the 5th/6th
     * generation on. Touch ID iPads keep their own identifier families. */
    private static readonly FACE_ID_IPAD_MAJOR = 8;
    private static readonly FACE_ID_IPAD_RANGES: ReadonlyArray<{ major: number; from: number; to: number }> = [
        { major: 13, from: 4, to: 11 },
        { major: 14, from: 3, to: 6 },
        { major: 16, from: 3, to: 6 },
    ];

    public read(): BiometricKind {
        if (Platform.OS !== 'ios') {
            return BiometricKind.Biometrics;
        }
        const modelId = Device.modelId?.trim() ?? '';
        if (/^ipad/i.test(modelId)) {
            return BiometricKindReader.isFaceIdIpadModelId(modelId) ? BiometricKind.FaceId : BiometricKind.TouchId;
        }
        const modelName = Device.modelName;
        if (modelName === null || modelName.trim().length === 0) {
            return BiometricKind.Biometrics;
        }

        return BiometricKindReader.isTouchIdModel(modelName) ? BiometricKind.TouchId : BiometricKind.FaceId;
    }

    /** Whether the iPad hardware identifier (iPad8,10, iPad16,3…) carries Face ID.
     * Recent Pro generations share the 3-6 minor slot of their major family. */
    public static isFaceIdIpadModelId(modelId: string): boolean {
        const match = /^ipad(\d+),(\d+)$/i.exec(modelId.trim());
        if (match === null) {
            return false;
        }
        const major = Number(match[1]);
        const minor = Number(match[2]);
        if (major === BiometricKindReader.FACE_ID_IPAD_MAJOR) {
            return true;
        }
        if (major > 16 && minor >= 3 && minor <= 6) {
            return true;
        }

        return BiometricKindReader.FACE_ID_IPAD_RANGES.some(
            (range) => range.major === major && minor >= range.from && minor <= range.to,
        );
    }

    /** Older iPhones (5 to 8, SE) carry Touch ID; recent iPhones carry Face ID.
     * Without a hardware identifier an iPad name only proves Touch ID. */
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
