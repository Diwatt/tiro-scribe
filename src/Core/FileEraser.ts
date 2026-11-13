import { File } from 'expo-file-system';

/**
 * FileEraser – Deletes a file without failing when it is absent: File.delete()
 * throws on a missing file, while cleanup and recovery paths must be idempotent
 * (the leftover they remove may simply not exist).
 */
export class FileEraser {
    public static eraseIfPresent(target: File | string): void {
        const file = typeof target === 'string' ? new File(target) : target;
        if (file.exists) {
            file.delete();
        }
    }
}
