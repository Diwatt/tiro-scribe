import { Localization } from '@/Localization';
import { DecimalLabel } from '@/Localization';

const mockDevice = {
    totalMemory: 4 * 1024 ** 3 as number | null,
    osVersion: '17.0' as string | null,
    osName: 'iOS' as string | null,
    supportedCpuArchitectures: ['arm64'] as string[] | null,
};

jest.mock('react-native', () => ({
    Platform: {
        get OS() {
            return (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS ?? 'ios';
        },
    },
}));

jest.mock('expo-device', () => ({
    get totalMemory() {
        return mockDevice.totalMemory;
    },
    get osVersion() {
        return mockDevice.osVersion;
    },
    get osName() {
        return mockDevice.osName;
    },
    get supportedCpuArchitectures() {
        return mockDevice.supportedCpuArchitectures;
    },
}));

import { DeviceRequirementPresenter } from '@/ViewModel/Start/DeviceRequirementPresenter';

const localization = new Localization();
const LL = localization.getLL();
const reader = new DeviceRequirementPresenter(localization);

const setPlatform = (os: 'ios' | 'android'): void => {
    (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS = os;
};

describe('DeviceRequirementPresenter', () => {
    beforeEach(() => {
        setPlatform('ios');
        mockDevice.totalMemory = 4 * 1024 ** 3;
        mockDevice.osVersion = '17.0';
        mockDevice.osName = 'iOS';
        mockDevice.supportedCpuArchitectures = ['arm64'];
    });

    it('lists memory, system and processor with the real values of this phone', () => {
        const requirements = reader.read();

        expect(requirements.map((requirement) => requirement.name)).toEqual([
            LL.incompatible.memory(),
            LL.incompatible.system(),
            LL.incompatible.processor(),
        ]);
        expect(requirements[0].actual).toBe(LL.incompatible.gigabytes({ size: DecimalLabel.format(4, 'en', 1) }));
        expect(requirements[0].required).toBe(
            LL.incompatible.requiredValue({ value: LL.incompatible.gigabytes({ size: DecimalLabel.format(1.5, 'en', 1) }) }),
        );
        expect(requirements[0].isMet).toBe(true);
        expect(requirements[1].actual).toBe('iOS 17.0');
        expect(requirements[1].required).toBe(
            LL.incompatible.requiredValue({ value: LL.incompatible.systemRequired({ os: 'iOS', version: '12.0' }) }),
        );
        expect(requirements[1].isMet).toBe(true);
        expect(requirements[2].actual).toBe('arm64');
        expect(requirements[2].required).toBe(
            LL.incompatible.requiredValue({ value: LL.incompatible.processorRequired() }),
        );
        expect(requirements[2].isMet).toBe(true);
    });

    it('flags a memory below the threshold', () => {
        mockDevice.totalMemory = 1 * 1024 ** 3;

        const memory = reader.read()[0];

        expect(memory.isMet).toBe(false);
    });

    it('flags an OS version below the threshold', () => {
        mockDevice.osVersion = '11.0';

        const system = reader.read()[1];

        expect(system.isMet).toBe(false);
        expect(system.actual).toBe('iOS 11.0');
    });

    it('flags a 32-bit only processor', () => {
        mockDevice.supportedCpuArchitectures = ['armeabi-v7a'];

        const processor = reader.read()[2];

        expect(processor.isMet).toBe(false);
        expect(processor.actual).toBe('armeabi-v7a');
    });

    it('reads the Android matrix and labels the system as Android', () => {
        setPlatform('android');
        mockDevice.osName = 'Android';
        mockDevice.osVersion = '14';
        mockDevice.totalMemory = 6 * 1024 ** 3;
        mockDevice.supportedCpuArchitectures = ['arm64-v8a'];

        const requirements = reader.read();

        expect(requirements[0].isMet).toBe(true);
        expect(requirements[1].actual).toBe('Android 14');
        expect(requirements[1].required).toBe(
            LL.incompatible.requiredValue({ value: LL.incompatible.systemRequired({ os: 'Android', version: '9.0' }) }),
        );
        expect(requirements[1].isMet).toBe(true);
        expect(requirements[2].isMet).toBe(true);
    });

    it('reads unknown device facts without crashing', () => {
        mockDevice.totalMemory = null;
        mockDevice.osVersion = null;
        mockDevice.supportedCpuArchitectures = null;

        const requirements = reader.read();

        expect(requirements[0].actual).toBe(LL.incompatible.unknown());
        expect(requirements[0].isMet).toBe(true);
        expect(requirements[1].actual).toBe(LL.incompatible.unknown());
        expect(requirements[1].isMet).toBe(false);
        expect(requirements[2].actual).toBe(LL.incompatible.unknown());
        expect(requirements[2].isMet).toBe(true);
    });
});
