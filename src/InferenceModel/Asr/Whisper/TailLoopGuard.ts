import { SpeechSegment } from '../Transcript/SpeechSegment';

/**
 * TailLoopGuard – Flags the dated piece whose text ends in a fast run of one
 * word repeated: a decoder loop the token-level guard missed, its copies
 * sitting inside an otherwise varied tail. The text stays as is; the piece
 * is marked with the loop-break confidence so a retry can re-decode its
 * audio from the piece's start.
 */
export class TailLoopGuard {
    /** How many trailing identical words flag a piece as a suspected tail loop. */
    public static readonly TAIL_LOOP_MIN_WORD_RUN = 4;
    public static readonly TAIL_LOOP_MIN_WORDS_PER_SECOND = 5.5;
    /** Confidence forced on a piece holding a loop: kept text that survived a
     * stuck decode must never read as reliable. */
    public static readonly LOOP_BREAK_CONFIDENCE = 0.2;

    /** Flags the first piece ending in a fast run of one repeated word and
     * returns its start time, or null when no piece matches. */
    public flagSuspectedTailLoop(segments: SpeechSegment[]): number | null {
        for (let index = 0; index < segments.length; index++) {
            const segment = segments[index];
            if (segment === undefined || !this.isSuspectedTailLoop(segment)) {
                continue;
            }
            segments[index] = new SpeechSegment(
                segment.startMs,
                segment.endMs,
                segment.text,
                TailLoopGuard.LOOP_BREAK_CONFIDENCE,
            );

            return segment.startMs;
        }

        return null;
    }

    private isSuspectedTailLoop(segment: SpeechSegment): boolean {
        const words = this.getWords(segment.text);
        const seconds = (segment.endMs - segment.startMs) / 1000;

        return (
            this.tailRun(words) >= TailLoopGuard.TAIL_LOOP_MIN_WORD_RUN &&
            seconds > 0 &&
            words.length / seconds >= TailLoopGuard.TAIL_LOOP_MIN_WORDS_PER_SECOND
        );
    }

    /** The consecutive repeats of the last word at the end of the piece. */
    private tailRun(words: readonly string[]): number {
        if (words.length === 0) {
            return 0;
        }
        const lastWord = words[words.length - 1];
        let run = 0;
        for (let index = words.length - 1; index >= 0 && words[index] === lastWord; index--) {
            run += 1;
        }

        return run;
    }

    private getWords(text: string): readonly string[] {
        return text.split(/[^\p{L}\p{N}']+/u).filter((word) => word.length > 0);
    }
}
