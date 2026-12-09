import { NativeModuleUnavailableException } from './NativeModuleUnavailableException';
import type { SpeechEngine } from './Value/SpeechEngine';
import type { TranscriptionOptionsPayload } from './Value/TranscriptionOptions';

/** Contract of the native on-device speech module, lazily resolved through
 * requireNativeModule. Payloads arrive unvalidated: each facade method parses
 * them against the schema of its domain class. */
export type NativeOnDeviceSpeechModule = {
    getAvailability(locale: string, engine: SpeechEngine): Promise<unknown>;
    requestLanguageAssets(locale: string, engine: SpeechEngine): Promise<string>;
    startTranscription(filePath: string, locale: string, options: TranscriptionOptionsPayload): Promise<void>;
    startStream(locale: string, options: TranscriptionOptionsPayload): Promise<void>;
    pushPcm(data: Uint8Array): Promise<void>;
    finishStream(): Promise<void>;
    stop(): Promise<void>;
    addListener(event: string, listener: (payload: unknown) => void): Promise<{ remove: () => void }>;
};

/** Lazily loads the native module via dynamic import to prevent
 * PlatformConstants TurboModule crash during module evaluation. Cached after
 * the first call. */
export class NativeOnDeviceSpeech {
    public static readonly END_EVENT = 'onEnd';
    public static readonly ERROR_EVENT = 'onError';
    public static readonly PARTIAL_EVENT = 'onPartial';
    public static readonly STATEMENT_EVENT = 'onStatement';

    private nativeModule: NativeOnDeviceSpeechModule | null = null;

    public async getAvailability(locale: string, engine: SpeechEngine): Promise<unknown> {
        return this.getNativeModule().then((nativeModule) => nativeModule.getAvailability(locale, engine));
    }

    public async requestLanguageAssets(locale: string, engine: SpeechEngine): Promise<string> {
        return this.getNativeModule().then((nativeModule) => nativeModule.requestLanguageAssets(locale, engine));
    }

    public async startTranscription(
        filePath: string,
        locale: string,
        options: TranscriptionOptionsPayload,
    ): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.startTranscription(filePath, locale, options));
    }

    public async startStream(locale: string, options: TranscriptionOptionsPayload): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.startStream(locale, options));
    }

    public async pushPcm(data: Uint8Array): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.pushPcm(data));
    }

    public async finishStream(): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.finishStream());
    }

    public async stop(): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.stop());
    }

    public async subscribe(event: string, listener: (payload: unknown) => void): Promise<{ remove: () => void }> {
        return this.getNativeModule().then((nativeModule) => nativeModule.addListener(event, listener));
    }

    private async getNativeModule(): Promise<NativeOnDeviceSpeechModule> {
        if (this.nativeModule == null) {
            try {
                const { requireNativeModule } = await import('expo-modules-core');
                this.nativeModule = requireNativeModule('OnDeviceSpeech');
            } catch (err) {
                const original = err instanceof Error ? err.message : String(err);
                throw new NativeModuleUnavailableException(
                    `OnDeviceSpeech native module unavailable. ` +
                        `Make sure you are running a development build with the module compiled in ` +
                        `(npx expo run:ios / run:android), not Expo Go.\n` +
                        `Original error: ${original}`,
                );
            }

            if (!this.nativeModule) {
                throw new NativeModuleUnavailableException('OnDeviceSpeech native module initialization failed unexpectedly.');
            }
        }

        return this.nativeModule;
    }
}
