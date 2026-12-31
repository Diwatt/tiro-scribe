/**
 * MinimumHardwareVerifier and DeviceCompatibilityVerifier tests. Mocks expo-device to assert
 * isCompatible() behavior; DeviceCompatibilityVerifier holds the compatibility matrix (iOS/Android mins).
 */

import { DeviceType } from 'expo-device';
import { HardwareVerifierException } from '@/Exception';
import { DEFAULT_MATRIX, DeviceCompatibilityVerifier } from '@/Security/DeviceCompatibilityVerifier';
import { MinimumHardwareVerifier } from '@/Security/MinimumHardwareVerifier';
import { AppLogger } from '@/Core/AppLogger';
import { AppConfig } from '@/Core/AppConfig';
import { DeviceLogLocation } from '@/Core/DeviceLogLocation';

// Create a mock logger instance for testing
const mockConfig = {
    isDev: true,
    databaseName: 'test.db',
    projectionSalt: 'test-salt',
} as AppConfig;

const mockLogger = new AppLogger(mockConfig, new DeviceLogLocation());

const mockDevice = {
    deviceType: DeviceType.PHONE,
    osVersion: '15.0',
    osName: 'iOS',
    totalMemory: 4 * 1024 ** 3,
    supportedCpuArchitectures: ['arm64'] as string[],
};

jest.mock('react-native', () => ({
    Platform: {
        get OS() {
            return (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS ?? 'ios';
        },
    },
}));

jest.mock('expo-device', () => ({
    DeviceType: { PHONE: 2, TABLET: 3, DESKTOP: 4, TV: 5 },
    get deviceType() {
        return mockDevice.deviceType;
    },
    get osVersion() {
        return mockDevice.osVersion;
    },
    get osName() {
        return mockDevice.osName;
    },
    get totalMemory() {
        return mockDevice.totalMemory;
    },
    get supportedCpuArchitectures() {
        return mockDevice.supportedCpuArchitectures;
    },
}));

function setPlatform(os: 'ios' | 'android' | 'web') {
    (global as unknown as { __platformOS: 'ios' | 'android' | 'web' }).__platformOS = os;
}

describe('MinimumHardwareVerifier', () => {
    let verifier: MinimumHardwareVerifier;

    describe('constructor', () => {
        it('succeeds with logger and mins', () => {
            expect(() => new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0')).not.toThrow();
        });

        it('throws HardwareVerifierException when minVersion is not parseable', () => {
            expect(() => new MinimumHardwareVerifier(mockLogger, 3.8, '')).toThrow(HardwareVerifierException);
            expect(() => new MinimumHardwareVerifier(mockLogger, 3.8, 'invalid')).toThrow(/minSemver is not parseable/);
        });
    });

    beforeEach(() => {
        setPlatform('ios');
        mockDevice.deviceType = DeviceType.PHONE;
        mockDevice.osVersion = '15.0';
        mockDevice.osName = 'iOS';
        mockDevice.totalMemory = 4 * 1024 ** 3;
        mockDevice.supportedCpuArchitectures = ['arm64'];
    });

    describe('isCompatible', () => {
        it('returns true on iOS when version, RAM and 64-bit are satisfied (iOS matrix)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.osVersion = '15.0';
            mockDevice.totalMemory = 4 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns false on iOS when CPU is 32-bit only', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.supportedCpuArchitectures = ['armv7'];
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns true on iOS when supportedCpuArchitectures includes x86_64 (simulator)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.supportedCpuArchitectures = ['x86_64'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns true on Android when version (>=9.0.0), totalMemory (>=6GB) and 64-bit are satisfied (Android matrix)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '14';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a', 'armeabi-v7a'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns false on Android when CPU is 32-bit only', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '14';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['armeabi-v7a'];
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on Android when OS version is below minimum (9.0.0)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '8.0';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a'];
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on Android when totalMemory is below minimum (6GB)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '14';
            mockDevice.totalMemory = 4 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a'];
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on iOS when OS version is below minimum (12.0.0)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.osVersion = '11.0';
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on iOS when OS version is empty or unavailable', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.osVersion = '';
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on iOS when totalMemory is below minimum (3.8GB)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.totalMemory = 2 * 1024 ** 3;
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns true on iOS when OS version is exactly at minimum (12.0.0)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.osVersion = '12.0.0';
            mockDevice.totalMemory = 4 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns true on Android when OS version is exactly at minimum (9.0.0)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '9.0.0';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns true when deviceType is TABLET (iOS)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.deviceType = DeviceType.TABLET;
            mockDevice.osVersion = '15.0';
            mockDevice.totalMemory = 4 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns true when deviceType is TABLET (Android)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.deviceType = DeviceType.TABLET;
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '14';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns false when deviceType is DESKTOP', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.deviceType = DeviceType.DESKTOP;
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false when deviceType is TV', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.deviceType = DeviceType.TV;
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on Android when OS version is empty or unavailable', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '9.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a'];
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns true when supportedCpuArchitectures is empty (no 32-bit-only check)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 3.8, '12.0.0');
            setPlatform('ios');
            mockDevice.supportedCpuArchitectures = [];
            mockDevice.osVersion = '15.0';
            mockDevice.totalMemory = 4 * 1024 ** 3;
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns true when custom mins are passed (lower bar)', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 2, '11.0.0');
            setPlatform('ios');
            mockDevice.osVersion = '11.0';
            mockDevice.totalMemory = 2.5 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64'];
            expect(verifier.isCompatible()).toBe(true);
        });

        it('returns false on iOS when version below passed minimum', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '14.0.0');
            setPlatform('ios');
            mockDevice.osVersion = '13.0';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64'];
            expect(verifier.isCompatible()).toBe(false);
        });

        it('returns false on Android when version below passed minimum', () => {
            verifier = new MinimumHardwareVerifier(mockLogger, 6, '14.0.0');
            setPlatform('android');
            mockDevice.osName = 'Android';
            mockDevice.osVersion = '13.0';
            mockDevice.totalMemory = 6 * 1024 ** 3;
            mockDevice.supportedCpuArchitectures = ['arm64-v8a'];
            expect(verifier.isCompatible()).toBe(false);
        });
    });
});

describe('DeviceCompatibilityVerifier', () => {
    it('succeeds with default matrix', () => {
        expect(() => new DeviceCompatibilityVerifier(DEFAULT_MATRIX, mockLogger)).not.toThrow();
    });
});
