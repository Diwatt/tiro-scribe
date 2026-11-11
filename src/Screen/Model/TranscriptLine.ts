import type { Speaker } from '@/Components/Kit';
import { TranscriptSegment } from './TranscriptSegment';
import { TurnTiming } from './TurnTiming';

/** One speechTurn of a transcript, attributed to a speaker, with its timing cues. */
export class TranscriptLine {
    private constructor(
        public readonly speaker: Speaker,
        public readonly segments: ReadonlyArray<TranscriptSegment>,
        public readonly time: string,
        public readonly timing: TurnTiming,
    ) {}

    public get text(): string {
        return this.segments
            .filter((segment) => !segment.isPause())
            .map((segment) => segment.text)
            .join(' ');
    }

    public static create(speaker: Speaker, text: string, time: string, timing = TurnTiming.NONE): TranscriptLine {
        return new TranscriptLine(speaker, [TranscriptSegment.speech(text)], time, timing);
    }

    public static createSegmented(
        speaker: Speaker,
        segments: ReadonlyArray<TranscriptSegment>,
        time: string,
        timing = TurnTiming.NONE,
    ): TranscriptLine {
        return new TranscriptLine(speaker, segments, time, timing);
    }

    public static isFirstOfGroup(lines: ReadonlyArray<TranscriptLine>, index: number): boolean {
        const previous = lines[index - 1];

        return !previous || previous.speaker !== lines[index].speaker;
    }

    public static isLastOfGroup(lines: ReadonlyArray<TranscriptLine>, index: number): boolean {
        const next = lines[index + 1];

        return !next || next.speaker !== lines[index].speaker;
    }
}
