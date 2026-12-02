import { Paths } from 'expo-file-system';
import { DiskSpace } from '@/Service/DiskSpace';

describe('DiskSpace', () => {
    it('reads the available bytes of the internal storage', () => {
        const spy = jest.spyOn(Paths, 'availableDiskSpace', 'get').mockReturnValue(41_000_000_000);

        expect(new DiskSpace().getAvailableBytes()).toBe(41_000_000_000);
        spy.mockRestore();
    });
});
