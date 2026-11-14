import type { SpeechTurn } from '@/Entity';
import type { PipelineTimings } from '../PipelineTimings';

/**
 * StreamTranscription - speechTurns of one StreamTranscriber run, the
 * cumulative phase timings of the pull pipeline that produced them and the
 * identity of the ASR engine that ran (read from its capabilities, so the
 * persisted Transcription carries the model actually used).
 */
export class StreamTranscription {
    public constructor(
        public readonly speechTurns: SpeechTurn[],
        public readonly timings: PipelineTimings,
        public readonly asrModelName: string,
        public readonly asrModelVersion: string,
    ) {}
}
