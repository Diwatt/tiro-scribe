import { z } from 'zod';
import { SpeechEngine } from './SpeechEngine';

/** What one bench run asks of the engine: which engine, and how the Android
 * file feed is paced (burst or real time) and segmented (per-utterance final
 * results, mandatory for long fixtures). */
export class TranscriptionOptions {
    /** The shape of the options the native module receives. */
    public static readonly SCHEMA = z.object({
        engine: z.enum(SpeechEngine),
        pacedRealTime: z.boolean(),
        segmentedSession: z.boolean(),
    });

    public constructor(
        public readonly engine: SpeechEngine = SpeechEngine.SpeechTranscriber,
        public readonly pacedRealTime: boolean = false,
        public readonly segmentedSession: boolean = true,
    ) {}

    public toNative(): TranscriptionOptionsPayload {
        return {
            engine: this.engine,
            pacedRealTime: this.pacedRealTime,
            segmentedSession: this.segmentedSession,
        };
    }
}

export type TranscriptionOptionsPayload = z.infer<typeof TranscriptionOptions.SCHEMA>;
