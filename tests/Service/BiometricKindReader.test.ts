import { BiometricKind } from '@/Screen/Display/Start/BiometricKind';

const mockDevice: { modelName: string | null } = { modelName: 'iPhone 15 Pro' };

jest.mock('react-native', () => ({
    Platform: {
        get OS() {
            return (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS ?? 'ios';
        },
    },
}));

jest.mock('expo-device', () => ({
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
});
