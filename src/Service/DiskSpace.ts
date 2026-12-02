import { Paths } from 'expo-file-system';
import { Container } from '@/Core/Container';

/** DiskSpace - reads the free space left on the device's internal storage. */
export class DiskSpace {
    public getAvailableBytes(): number {
        return Paths.availableDiskSpace;
    }
}

Container.register(DiskSpace, () => new DiskSpace());
