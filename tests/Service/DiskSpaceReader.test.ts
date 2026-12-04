import { Paths } from 'expo-file-system';
import { DiskSpaceReader } from '@/Service/DiskSpaceReader';

describe('DiskSpaceReader', () => {
    it('reads the available bytes of the internal storage', () => {
        const spy = jest.spyOn(Paths, 'availableDiskSpace', 'get').mockReturnValue(41_000_000_000);

        expect(new DiskSpaceReader().getAvailableBytes()).toBe(41_000_000_000);
        spy.mockRestore();
    });
});
