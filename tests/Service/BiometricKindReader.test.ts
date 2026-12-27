import { BiometricKind } from '@/Screen/Display/Start/BiometricKind';

const mockDevice: { modelId: string | null; modelName: string | null } = {
    modelId: null,
    modelName: 'iPhone 15 Pro',
};

jest.mock('react-native', () => ({
    Platform: {
        get OS() {
            return (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS ?? 'ios';
        },
    },
}));

jest.mock('expo-device', () => ({
    get modelId() {
        return mockDevice.modelId;
    },
    get modelName() {
        return mockDevice.modelName;
    },
}));

import { BiometricKindReader } from '@/Service/BiometricKindReader';

const setPlatform = (os: 'ios' | 'android'): void => {
    (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS = os;
};

describe('BiometricKindReader', () => {
    beforeEach(() => {
        setPlatform('ios');
        mockDevice.modelId = null;
        mockDevice.modelName = 'iPhone 15 Pro';
    });

    it('names Face ID on a recent iPhone', () => {
        expect(new BiometricKindReader().read()).toBe(BiometricKind.FaceId);
    });

    it('names Touch ID on an iPhone SE', () => {
        mockDevice.modelName = 'iPhone SE (3rd generation)';

        expect(new BiometricKindReader().read()).toBe(BiometricKind.TouchId);
    });

    it('names Touch ID on an iPhone 8', () => {
        mockDevice.modelName = 'iPhone 8';

        expect(new BiometricKindReader().read()).toBe(BiometricKind.TouchId);
    });

    it('names Touch ID on an iPad', () => {
        mockDevice.modelName = 'iPad (8th generation)';

        expect(new BiometricKindReader().read()).toBe(BiometricKind.TouchId);
    });

    it('falls back to generic biometrics when the model is unknown', () => {
        mockDevice.modelName = null;

        expect(new BiometricKindReader().read()).toBe(BiometricKind.Biometrics);
    });

    it('names generic biometrics on Android', () => {
        setPlatform('android');
        mockDevice.modelName = 'Pixel 10a';

        expect(new BiometricKindReader().read()).toBe(BiometricKind.Biometrics);
    });

    it('treats an empty model name as unknown', () => {
        expect(BiometricKindReader.isTouchIdModel('   ')).toBe(false);
    });

    it('names Face ID on an iPad Pro Face ID hardware identifier', () => {
        mockDevice.modelId = 'iPad8,10';
        mockDevice.modelName = 'iPad Pro (11-inch) (2nd generation)';

        expect(new BiometricKindReader().read()).toBe(BiometricKind.FaceId);
    });

    it.each(['iPad13,4', 'iPad13,11', 'iPad14,3', 'iPad14,6', 'iPad16,3', 'iPad16,6', 'iPad17,4'])(
        'names Face ID on the iPad Pro hardware identifier %s',
        (modelId) => {
            mockDevice.modelId = modelId;
            mockDevice.modelName = 'iPad Pro';

            expect(new BiometricKindReader().read()).toBe(BiometricKind.FaceId);
        },
    );

    it.each(['iPad13,18', 'iPad14,2', 'iPad16,1', 'iPad13,16'])(
        'names Touch ID on the iPad hardware identifier %s',
        (modelId) => {
            mockDevice.modelId = modelId;
            mockDevice.modelName = 'iPad';

            expect(new BiometricKindReader().read()).toBe(BiometricKind.TouchId);
        },
    );

    it('reads an out-of-range iPad minor slot as Touch ID', () => {
        expect(BiometricKindReader.isFaceIdIpadModelId('iPad13,12')).toBe(false);
        expect(BiometricKindReader.isFaceIdIpadModelId('iPad14,7')).toBe(false);
    });

    it('rejects a malformed hardware identifier', () => {
        expect(BiometricKindReader.isFaceIdIpadModelId('iPad')).toBe(false);
        expect(BiometricKindReader.isFaceIdIpadModelId('')).toBe(false);
    });
});
