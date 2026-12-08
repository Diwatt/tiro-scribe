import { z } from 'zod';
import { SpeechAssetStatus } from './SpeechAssetStatus';

/** What the device answers before a run: whether the on-device engine exists
 * and where the language pack stands. */
export class SpeechAvailability {
    /** The shape of one asset status, shared by the availability and the install result. */
    public static readonly STATUS_SCHEMA = z.enum(SpeechAssetStatus);

    /** The shape of the native availability payload. */
    public static readonly SCHEMA = z.object({
        isOnDeviceAvailable: z.boolean(),
        status: SpeechAvailability.STATUS_SCHEMA,
        installedLanguages: z.array(z.string()),
        pendingLanguages: z.array(z.string()),
        supportedLanguages: z.array(z.string()),
    });

    public constructor(
        public readonly isOnDeviceAvailable: boolean,
        public readonly status: SpeechAssetStatus,
        public readonly installedLanguages: readonly string[],
        public readonly pendingLanguages: readonly string[],
        public readonly supportedLanguages: readonly string[],
    ) {}

    /** @throws {ZodError} When the native payload leaves the contract. */
    public static fromNative(payload: unknown): SpeechAvailability {
        const native = SpeechAvailability.SCHEMA.parse(payload);

        return new SpeechAvailability(
            native.isOnDeviceAvailable,
            native.status,
            native.installedLanguages,
            native.pendingLanguages,
            native.supportedLanguages,
        );
    }

    public hasLocaleInstalled(locale: string): boolean {
        const language = locale.split('-')[0].toLowerCase();

        return this.installedLanguages.some((installed) => installed.toLowerCase().startsWith(language));
    }

    public hasLocaleSupported(locale: string): boolean {
        const language = locale.split('-')[0].toLowerCase();

        return this.supportedLanguages.some((supported) => supported.toLowerCase().startsWith(language));
    }
}
