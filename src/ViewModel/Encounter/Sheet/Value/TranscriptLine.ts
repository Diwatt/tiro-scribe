import type { Speaker } from '@/Entity';
import { TranscriptSegment } from './TranscriptSegment';
import { TurnTiming } from './TurnTiming';

/** One speechTurn of a transcript, attributed to a localized speaker label,
 * with its timing cues. The id is the speechTurn the line was built from: it
 * keys the rendered list across refreshes. isUncertain marks a turn whose
 * speaker or whose own words read doubtful on the display thresholds. */
export class TranscriptLine {
    public constructor(
        public readonly id: string,
        public readonly speaker: Speaker,
        public readonly speakerLabel: string,
        public readonly segments: readonly TranscriptSegment[],
        public readonly time: string,
        public readonly timing = TurnTiming.NONE,
        public readonly isUncertain = false,
        public readonly startMs = 0,
        public readonly cueLabel: string | null = null,
    ) {}

    /** The single uppercase letter shown on the speaker badge. */
    public get speakerInitial(): string {
        return this.speakerLabel.charAt(0).toUpperCase();
    }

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
        isUncertain = false,
        startMs = 0,
        cueLabel: string | null = null,
    ): TranscriptLine {
        return new TranscriptLine(
            id,
            speaker,
            speakerLabel,
            [TranscriptSegment.speech(text)],
            time,
            timing,
            isUncertain,
            startMs,
            cueLabel,
        );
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
