import { z } from 'zod';
import { SpeechErrorCode } from './SpeechErrorCode';

/** One failure reported by the native engine: a stable code and a message. */
export class SpeechFailure {
    /** The shape of the native failure payload. */
    public static readonly SCHEMA = z.object({
        // a native code the JS side does not know yet must not break the event stream
        code: z.enum(SpeechErrorCode).catch(SpeechErrorCode.EngineFailed),
        message: z.string(),
    });

    public constructor(
        public readonly code: SpeechErrorCode,
        public readonly message: string,
    ) {}

    /** @throws {ZodError} When the native payload leaves the contract. */
    public static fromNative(payload: unknown): SpeechFailure {
        const native = SpeechFailure.SCHEMA.parse(payload);

        return new SpeechFailure(native.code, native.message);
    }
}
