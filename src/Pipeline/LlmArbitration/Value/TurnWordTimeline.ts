import type { SpeechWord } from 'on-device-speech';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeechTurnCut } from './SpeechTurnCut';

/**
 * TurnWordTimeline - the words of one turn's text and the instant each starts
 * at: the split index the LLM answers is mapped onto a real instant. The dated
 * words come from a native track's timings; without them (Whisper keeps none),
 * the instant is proportional to the word's character position in the turn.
 */
export class TurnWordTimeline {
    private static readonly WORD_PATTERN = /[\p{L}\p{N}]+/gu;

    public constructor(
        public readonly turn: SpeechTurn,
        private readonly words: readonly SpeechWord[] = [],
    ) {}

    /** The words of the turn text, in reading order. */
    public getWords(): readonly string[] {
        return this.getWordOffsets().map((offset) => offset.text);
    }

    /** The cut before `wordIndex` (0-based), or null when the index sits on an
     * edge or the instant falls outside the turn. */
    public getCutOf(wordIndex: number): SpeechTurnCut | null {
        const offsets = this.getWordOffsets();
        if (wordIndex <= 0 || wordIndex >= offsets.length) {
            return null;
        }
        const splitAtMs = this.getSplitAtMsOf(wordIndex, offsets.length);
        if (splitAtMs === null) {
            return null;
        }
        const cutOffset = (offsets[wordIndex] as { start: number }).start;

        return new SpeechTurnCut(
            splitAtMs,
            this.turn.text.slice(0, cutOffset),
            this.turn.text.slice(cutOffset),
        );
    }

    private getSplitAtMsOf(wordIndex: number, nbWords: number): number | null {
        const splitAtMs =
            this.words.length === nbWords
                ? (this.words[wordIndex] as SpeechWord).startMs
                : this.turn.startTime + Math.round(((this.turn.endTime - this.turn.startTime) * wordIndex) / nbWords);

        return splitAtMs > this.turn.startTime && splitAtMs < this.turn.endTime ? splitAtMs : null;
    }

    private getWordOffsets(): readonly { start: number; text: string }[] {
        const offsets: { start: number; text: string }[] = [];
        for (const match of this.turn.text.matchAll(TurnWordTimeline.WORD_PATTERN)) {
            offsets.push({ start: match.index, text: match[0] });
        }

        return offsets;
    }
}
