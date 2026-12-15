/**
 * DeviceModelReader tests: the stable device model id comes from expo-device
 * modelId first, the public model name otherwise, and the user-given device
 * name is never read.
 */

const mockDeviceState: {
    deviceName: string | null;
    modelId: string | null;
    modelName: string | null;
} = {
    deviceName: 'Vivian iPhone',
    modelId: null,
    modelName: 'Pixel 10a',
};

jest.mock('expo-device', () => ({
    get deviceName() {
        return mockDeviceState.deviceName;
    },
    get modelId() {
        return mockDeviceState.modelId;
    },
    get modelName() {
        return mockDeviceState.modelName;
    },
}));

import { DeviceModelReader } from '@/Pipeline';

describe('DeviceModelReader', () => {
    afterEach(() => {
        mockDeviceState.deviceName = 'Vivian iPhone';
        mockDeviceState.modelId = null;
        mockDeviceState.modelName = 'Pixel 10a';
    });

    it('prefers the platform model id when exposed', () => {
        mockDeviceState.modelId = 'iPhone7,2';
        mockDeviceState.modelName = 'iPhone 6';

        expect(new DeviceModelReader().read()).toBe('iPhone7,2');
    });

    it('falls back to the public model name when no model id exists', () => {
        expect(new DeviceModelReader().read()).toBe('Pixel 10a');
    });

    it('reads neither the user device name nor an unknown model as a name', () => {
        mockDeviceState.modelName = null;

        expect(new DeviceModelReader().read()).toBe('');
    });
});
