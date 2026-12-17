/** Contract of the native biometric-key-vault module, lazily resolved through
 * requireNativeModule. The wrapping key never leaves the hardware keystore:
 * plaintext and ciphertext are the only values crossing the bridge. */
export type NativeBiometricKeyVaultModule = {
    createKey(alias: string): Promise<void>;
    wrap(alias: string, plaintext: string, promptTitle: string, cancelTitle: string): Promise<string>;
    unwrap(alias: string, ciphertextBase64: string, promptTitle: string, cancelTitle: string): Promise<string>;
    deleteKey(alias: string): Promise<void>;
};

/** Lazily loads the native module via dynamic import to prevent
 * PlatformConstants TurboModule crash during module evaluation. Cached after
 * the first call. */
export class NativeBiometricKeyVault {
    private nativeModule: NativeBiometricKeyVaultModule | null = null;

    private async getNativeModule(): Promise<NativeBiometricKeyVaultModule> {
        if (this.nativeModule == null) {
            try {
                const { requireNativeModule } = await import('expo-modules-core');
                this.nativeModule = requireNativeModule('BiometricKeyVault');
            } catch (err) {
                const original = err instanceof Error ? err.message : String(err);
                throw new Error(
                    `BiometricKeyVault native module unavailable. ` +
                        `Make sure you are running a development build with the module compiled in ` +
                        `(npx expo run:ios / run:android), not Expo Go.\n` +
                        `Original error: ${original}`,
                );
            }

            if (!this.nativeModule) {
                throw new Error('BiometricKeyVault native module initialization failed unexpectedly.');
            }
        }

        return this.nativeModule;
    }

    public async createKey(alias: string): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.createKey(alias));
    }

    public async wrap(alias: string, plaintext: string, promptTitle: string, cancelTitle: string): Promise<string> {
        return this.getNativeModule().then((nativeModule) =>
            nativeModule.wrap(alias, plaintext, promptTitle, cancelTitle),
        );
    }

    public async unwrap(alias: string, ciphertextBase64: string, promptTitle: string, cancelTitle: string): Promise<string> {
        return this.getNativeModule().then((nativeModule) =>
            nativeModule.unwrap(alias, ciphertextBase64, promptTitle, cancelTitle),
        );
    }

    public async deleteKey(alias: string): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.deleteKey(alias));
    }
}

export const BiometricKeyVaultModule = new NativeBiometricKeyVault();
