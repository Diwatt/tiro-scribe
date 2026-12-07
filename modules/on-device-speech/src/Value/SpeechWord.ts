import { z } from 'zod';

/** One word with its audio bounds and the engine confidence, all times in ms
 * on the recording timeline. */
export class SpeechWord {
    /** The shape of one native word payload. */
    public static readonly SCHEMA = z.object({
        text: z.string(),
        startMs: z.number(),
        endMs: z.number(),
        confidence: z.number(),
    });

    public constructor(
        public readonly text: string,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly confidence: number,
    ) {}
}
