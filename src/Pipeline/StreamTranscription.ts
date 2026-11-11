import type { SpeechTurn } from '@/Entity';
import type { PipelineTimings } from './PipelineTimings';

/**
 * StreamTranscription - speechTurns of one StreamTranscriber run plus the
 * cumulative phase timings of the pull pipeline that produced them.
 */
export class StreamTranscription {
    private constructor(
        public readonly speechTurns: SpeechTurn[],
        public readonly timings: PipelineTimings,
    ) {}

    public static create(speechTurns: SpeechTurn[], timings: PipelineTimings): StreamTranscription {
        return new StreamTranscription(speechTurns, timings);
    }
}
