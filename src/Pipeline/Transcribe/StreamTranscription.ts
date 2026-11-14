import type { SpeechTurn } from '@/Entity';
import type { PipelineTimings } from '../PipelineTimings';

/**
 * StreamTranscription - speechTurns of one StreamTranscriber run, the
 * cumulative phase timings of the pull pipeline that produced them and the
 * signature of the ASR model that ran (name + version, read from the Asr
 * class so the persisted Transcription carries the model actually used).
 */
export class StreamTranscription {
    private constructor(
        public readonly speechTurns: SpeechTurn[],
        public readonly timings: PipelineTimings,
        public readonly asrModelName: string,
        public readonly asrModelVersion: string,
    ) {}

    public static create(
        speechTurns: SpeechTurn[],
        timings: PipelineTimings,
        asrModelName: string,
        asrModelVersion: string,
    ): StreamTranscription {
        return new StreamTranscription(speechTurns, timings, asrModelName, asrModelVersion);
    }
}
