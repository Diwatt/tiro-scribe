jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: { fs: { dirs: { SDCardDir: '', DocumentDir: '/documents' } } },
}));

import { DeviceLogLocation } from '@/Core/DeviceLogLocation';

describe('DeviceLogLocation without external files directory', () => {
    it('falls back to the documents directory', () => {
        const path = new DeviceLogLocation().getLogPath();

        expect(path).toBe('/documents/logs/app.log');
    });
});
