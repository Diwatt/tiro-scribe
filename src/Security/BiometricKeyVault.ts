import { BiometricKeyVaultModule } from 'biometric-key-vault';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';

/**
 * BiometricKeyVault – the hardware-gated slot of the vault biometry entry,
 * backed by the native biometric-key-vault module (AndroidKeyStore /
 * Keychain). The wrapping key never transits through JavaScript: the native
 * side encrypts and decrypts under the biometric prompt.
 */
export class BiometricKeyVault {
    /** Generates the gated key under the alias, replacing any previous entry. */
    public async createWrappingKey(alias: string): Promise<void> {
        await BiometricKeyVaultModule.createKey(alias);
    }

    /** Encrypts the plaintext under the gated key after the biometric prompt. */
    public async wrap(alias: string, plaintext: string, promptTitle: string, cancelTitle: string): Promise<string> {
        return BiometricKeyVaultModule.wrap(alias, plaintext, promptTitle, cancelTitle);
    }

    /** Decrypts a wrap payload after the biometric prompt. */
    public async decrypt(alias: string, ciphertextBase64: string, promptTitle: string, cancelTitle: string): Promise<string> {
        return BiometricKeyVaultModule.unwrap(alias, ciphertextBase64, promptTitle, cancelTitle);
    }

    /** Removes the entry if present; an absent entry is not an error. */
    public async delete(alias: string): Promise<void> {
        try {
            await BiometricKeyVaultModule.deleteKey(alias);
        } catch (error: unknown) {
            this.logger.warn('[BiometricKeyVault] delete failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    private get logger(): AppLogger {
        return Container.get(AppLogger);
    }
}

Container.register(BiometricKeyVault, () => new BiometricKeyVault());
