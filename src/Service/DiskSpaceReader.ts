import { Paths } from 'expo-file-system';
import { Container } from '@/Core/Container';

/** DiskSpaceReader - reads the free space left on the device's internal storage. */
export class DiskSpaceReader {
    public getAvailableBytes(): number {
        return Paths.availableDiskSpace;
    }
}

Container.register(DiskSpaceReader, () => new DiskSpaceReader());
