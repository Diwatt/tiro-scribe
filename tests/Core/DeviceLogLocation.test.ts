jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: {
        fs: {
            dirs: {
                SDCardDir: '/storage/emulated/0/Android/data/com.tiroscribe.app/files',
                DocumentDir: '/documents',
            },
        },
    },
}));

import { DeviceLogLocation } from '@/Core/DeviceLogLocation';

describe('DeviceLogLocation', () => {
    it('points the log at the external files directory when the device exposes one', () => {
        const path = new DeviceLogLocation().getLogPath();

        expect(path).toBe('/storage/emulated/0/Android/data/com.tiroscribe.app/files/logs/app.log');
    });

    it('points the previous log beside the log', () => {
        const path = new DeviceLogLocation().getPreviousLogPath();

        expect(path).toBe('/storage/emulated/0/Android/data/com.tiroscribe.app/files/logs/app.previous.log');
    });
});
