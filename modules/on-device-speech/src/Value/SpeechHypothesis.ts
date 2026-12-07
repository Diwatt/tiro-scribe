import { z } from 'zod';

/** The in-progress hypothesis the engine streams before a statement lands. */
export class SpeechHypothesis {
    /** The shape of the native hypothesis payload. */
    public static readonly SCHEMA = z.object({
        text: z.string(),
    });

    public constructor(public readonly text: string) {}

    /** @throws {ZodError} When the native payload leaves the contract. */
    public static fromNative(payload: unknown): SpeechHypothesis {
        return new SpeechHypothesis(SpeechHypothesis.SCHEMA.parse(payload).text);
    }
}
