import type { Speaker } from '@/Components/Kit';
import { TranscriptSegment } from './TranscriptSegment';
import { TurnTiming } from './TurnTiming';

/** One speechTurn of a transcript, attributed to a localized speaker label,
 * with its timing cues. The id is the speechTurn the line was built from: it
 * keys the rendered list across refreshes. isAttributionUncertain marks a
 * speaker the diarization labelled below the display reliability threshold. */
export class TranscriptLine {
    private constructor(
        public readonly id: string,
        public readonly speaker: Speaker,
        public readonly speakerLabel: string,
        public readonly segments: readonly TranscriptSegment[],
        public readonly time: string,
        public readonly timing: TurnTiming,
        public readonly isAttributionUncertain: boolean,
    ) {}

    public get text(): string {
        return this.segments
            .filter((segment) => !segment.isPause())
            .map((segment) => segment.text)
            .join(' ');
    }

    public static create(
        id: string,
        speaker: Speaker,
        speakerLabel: string,
        text: string,
        time: string,
        timing = TurnTiming.NONE,
        isAttributionUncertain = false,
    ): TranscriptLine {
        return new TranscriptLine(
            id,
            speaker,
            speakerLabel,
            [TranscriptSegment.speech(text)],
            time,
            timing,
            isAttributionUncertain,
        );
    }

    public static createSegmented(
        id: string,
        speaker: Speaker,
        speakerLabel: string,
        segments: readonly TranscriptSegment[],
        time: string,
        timing = TurnTiming.NONE,
        isAttributionUncertain = false,
    ): TranscriptLine {
        return new TranscriptLine(id, speaker, speakerLabel, segments, time, timing, isAttributionUncertain);
    }

    public static isFirstOfGroup(lines: readonly TranscriptLine[], index: number): boolean {
        const previous = lines[index - 1];

        return !previous || previous.speaker !== lines[index].speaker;
    }

    public static isLastOfGroup(lines: readonly TranscriptLine[], index: number): boolean {
        const next = lines[index + 1];

        return !next || next.speaker !== lines[index].speaker;
    }
}
