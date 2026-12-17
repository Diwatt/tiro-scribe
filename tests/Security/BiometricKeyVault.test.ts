const mockLogger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() };

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => mockLogger),
    },
}));

jest.mock('biometric-key-vault', () => ({
    BiometricKeyVaultModule: {
        createKey: jest.fn(async () => undefined),
        wrap: jest.fn(async () => 'native-ciphertext'),
        unwrap: jest.fn(async () => 'db-key'),
        deleteKey: jest.fn(async () => undefined),
    },
}));

import { BiometricKeyVaultModule } from 'biometric-key-vault';
import { BiometricKeyVault } from '@/Security/BiometricKeyVault';

describe('BiometricKeyVault', () => {
    const vault = new BiometricKeyVault();
    const alias = 'scribe_biometry_test-alias';

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('creates the gated wrapping key through the native module', async () => {
        await vault.createWrappingKey(alias);

        expect(BiometricKeyVaultModule.createKey).toHaveBeenCalledWith(alias);
    });

    it('wraps the plaintext through the native biometric prompt', async () => {
        await expect(vault.wrap(alias, 'db-key', 'Authenticate', 'Cancel')).resolves.toBe('native-ciphertext');
        expect(BiometricKeyVaultModule.wrap).toHaveBeenCalledWith(alias, 'db-key', 'Authenticate', 'Cancel');
    });

    it('decrypts the ciphertext through the native biometric prompt', async () => {
        await expect(vault.decrypt(alias, 'native-ciphertext', 'Authenticate', 'Cancel')).resolves.toBe('db-key');
        expect(BiometricKeyVaultModule.unwrap).toHaveBeenCalledWith(alias, 'native-ciphertext', 'Authenticate', 'Cancel');
    });

    it('deletes the entry', async () => {
        await vault.delete(alias);

        expect(BiometricKeyVaultModule.deleteKey).toHaveBeenCalledWith(alias);
    });

    it('tolerates a delete failure instead of throwing', async () => {
        (BiometricKeyVaultModule.deleteKey as jest.Mock).mockRejectedValue(new Error('keystore unavailable'));

        await expect(vault.delete(alias)).resolves.toBeUndefined();
    });
});
