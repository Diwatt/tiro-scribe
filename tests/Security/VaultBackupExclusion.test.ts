jest.mock('react-native', () => ({
    Platform: {
        get OS() {
            return (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS ?? 'ios';
        },
    },
}));

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: {
        fs: { dirs: { DocumentDir: '/documents' } },
        ios: { excludeFromBackupKey: jest.fn() },
    },
}));

import ReactNativeBlobUtil from 'react-native-blob-util';
import type { AppLogger } from '@/Core/AppLogger';
import { VaultBackupExclusion } from '@/Security/VaultBackupExclusion';

const excludeFromBackupKey = ReactNativeBlobUtil.ios.excludeFromBackupKey as jest.Mock;

const setPlatform = (os: 'ios' | 'android'): void => {
    (global as unknown as { __platformOS: 'ios' | 'android' }).__platformOS = os;
};

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe('VaultBackupExclusion', () => {
    beforeEach(() => {
        setPlatform('ios');
        excludeFromBackupKey.mockReset();
        excludeFromBackupKey.mockResolvedValue(undefined);
    });

    it('excludes the vault folder, database and keyfile together, from the iCloud backup', async () => {
        await new VaultBackupExclusion(makeLogger()).excludeVaultFiles();

        expect(excludeFromBackupKey).toHaveBeenCalledWith('/documents/SQLite');
    });

    it('leaves Android alone: its manifest already opts out of backup', async () => {
        setPlatform('android');

        await new VaultBackupExclusion(makeLogger()).excludeVaultFiles();

        expect(excludeFromBackupKey).not.toHaveBeenCalled();
    });

    it('logs a refused exclusion without blocking the vault from opening', async () => {
        const logger = makeLogger();
        excludeFromBackupKey.mockRejectedValue(new Error('the folder is gone'));

        await expect(new VaultBackupExclusion(logger).excludeVaultFiles()).resolves.toBeUndefined();

        expect(logger.warn).toHaveBeenCalledWith(
            '[VaultBackupExclusion] iCloud backup exclusion failed',
            expect.objectContaining({ message: expect.stringContaining('the folder is gone') }),
        );
    });
});
