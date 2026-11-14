import { DatedText } from './DatedText';

/**
 * SpeechSegment - one dated piece of an AsrTranscription: bounds and text
 * relative to the handed audio plus the token confidence the engine measured
 * for it (1 for a greedy decode). The pipeline offsets the bounds by the
 * AsrRunInput start to land on the absolute stream clock.
 */
export class SpeechSegment extends DatedText {
    public constructor(
        startMs: number,
        endMs: number,
        text: string,
        public readonly confidence: number,
    ) {
        super(startMs, endMs, text);
    }
}
