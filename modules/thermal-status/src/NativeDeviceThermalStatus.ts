/** Contract of the native thermal-status module, lazily resolved through
 * requireNativeModule. */
export type NativeThermalStatusModule = {
    getLevel(): Promise<number>;
    getHeadroom(): Promise<number | null>;
    addListener(event: string, listener: (payload: { level: number }) => void): Promise<{ remove: () => void }>;
};

/** Lazily loads the native module via dynamic import to prevent
 * PlatformConstants TurboModule crash during module evaluation. Cached after
 * the first call. */
export class NativeDeviceThermalStatus {
    private nativeModule: NativeThermalStatusModule | null = null;

    private async getNativeModule(): Promise<NativeThermalStatusModule> {
        if (this.nativeModule == null) {
            try {
                const { requireNativeModule } = await import('expo-modules-core');
                this.nativeModule = requireNativeModule('ThermalStatus');
            } catch (err) {
                const original = err instanceof Error ? err.message : String(err);
                throw new Error(
                    `ThermalStatus native module unavailable. ` +
                        `Make sure you are running a development build with the module compiled in ` +
                        `(npx expo run:ios / run:android), not Expo Go.\n` +
                        `Original error: ${original}`,
                );
            }

            if (!this.nativeModule) {
                throw new Error('ThermalStatus native module initialization failed unexpectedly.');
            }
        }

        return this.nativeModule;
    }

    public async getLevel(): Promise<number> {
        return this.getNativeModule().then((nativeModule) => nativeModule.getLevel());
    }

    public async getHeadroom(): Promise<number | null> {
        return this.getNativeModule().then((nativeModule) => nativeModule.getHeadroom());
    }

    public async addListener(
        event: string,
        listener: (payload: { level: number }) => void,
    ): Promise<{ remove: () => void }> {
        return this.getNativeModule().then((nativeModule) => nativeModule.addListener(event, listener));
    }
}
