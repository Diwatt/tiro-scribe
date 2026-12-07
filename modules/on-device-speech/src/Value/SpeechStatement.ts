import { z } from 'zod';
import { SpeechWord } from './SpeechWord';

/** One finalized statement of the OS engine: its text, its audio bounds and
 * the word timings the platform could provide. */
export class SpeechStatement {
    /** The shape of the native statement payload. */
    public static readonly SCHEMA = z.object({
        text: z.string(),
        startMs: z.number(),
        endMs: z.number(),
        words: z.array(SpeechWord.SCHEMA),
    });

    public constructor(
        public readonly text: string,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly words: readonly SpeechWord[],
    ) {}

    /** @throws {ZodError} When the native payload leaves the contract. */
    public static fromNative(payload: unknown): SpeechStatement {
        const native = SpeechStatement.SCHEMA.parse(payload);

        return new SpeechStatement(
            native.text,
            native.startMs,
            native.endMs,
            native.words.map((word) => new SpeechWord(word.text, word.startMs, word.endMs, word.confidence)),
        );
    }
}
