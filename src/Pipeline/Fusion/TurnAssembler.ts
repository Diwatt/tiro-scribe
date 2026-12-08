import type { SpeechWord } from 'on-device-speech';
import type { ComparedWord } from './Value/ComparedWord';
import { DivergentWord } from './Value/DivergentWord';
import { FusionWord } from './Value/FusionWord';
import type { Track } from './Value/Track';
import { TrackWord } from './Value/TrackWord';
import { TrackMode } from './Value/TrackMode';
import type { WordAlignment } from './Value/WordAlignment';

/**
 * TurnAssembler - assembles one reference turn from the track alignments: the
 * first track that dates a word keeps it, an unmatched reference word is
 * flagged once, and the words a track has in excess join the variants of the
 * reference word they replace, or of the trailing slot when they follow them
 * all. The reference text is never rewritten.
 */
export class TurnAssembler {
    private readonly referenceWords: readonly ComparedWord[];

    private readonly unmatched: boolean[];

    private readonly variants: TrackWord[][];

    private readonly words: FusionWord[];

    private constructor(referenceWords: readonly ComparedWord[]) {
        this.referenceWords = referenceWords;
        this.words = referenceWords.map((word) => new FusionWord(word.text, null, null, null, null));
        this.variants = referenceWords.map(() => []);
        this.variants.push([]);
        this.unmatched = referenceWords.map(() => false);
    }

    public static forWords(referenceWords: readonly ComparedWord[]): TurnAssembler {
        return new TurnAssembler(referenceWords);
    }

    public addAlignment(track: Track, alignment: WordAlignment): void {
        this.applyMatches(track, alignment);
        this.applyInsertions(track, alignment);
    }

    public getDivergentWordsOf(referenceSourceId: string): DivergentWord[] {
        const divergentWords: DivergentWord[] = [];
        for (let index = 0; index <= this.referenceWords.length; index += 1) {
            const variants = this.variants[index] ?? [];
            const referenceWord = this.referenceWords[index];
            if (referenceWord === undefined) {
                if (variants.length > 0) {
                    divergentWords.push(new DivergentWord(null, variants));
                }
                continue;
            }
            if (variants.length === 0 && !this.unmatched[index]) {
                continue;
            }
            divergentWords.push(new DivergentWord(new TrackWord(referenceSourceId, referenceWord.text), variants));
        }

        return divergentWords;
    }

    public getWords(): readonly FusionWord[] {
        return this.words;
    }

    /** The excess words of a track join the variants of the reference word they
     * replace, or of the trailing slot when they follow them all. */
    private applyInsertions(track: Track, alignment: WordAlignment): void {
        for (const insertion of alignment.insertions) {
            const index = TurnAssembler.getVariantIndexOf(
                insertion.referenceIndex,
                alignment.matches,
                this.variants,
                track.sourceId,
            );
            this.variants[index].push(new TrackWord(track.sourceId, insertion.word.text));
        }
    }

    /** The first track that dates a word keeps it; a track that spoke leaves
     * every reference word it did not match flagged once. */
    private applyMatches(track: Track, alignment: WordAlignment): void {
        const hasTrackWords = alignment.hasTrackWords();
        for (let index = 0; index < this.referenceWords.length; index += 1) {
            const matched = alignment.matches[index] ?? null;
            if (matched === null) {
                if (hasTrackWords) {
                    this.unmatched[index] = true;
                }
                continue;
            }
            if (this.words[index]?.sourceId === null) {
                this.words[index] = new FusionWord(
                    this.referenceWords[index].text,
                    track.sourceId,
                    matched.startMs,
                    matched.endMs,
                    track.mode === TrackMode.Complete ? matched.confidence : null,
                );
            }
        }
    }

    /** Where a track word with no reference counterpart belongs: the first
     * unmatched reference word from its position that this track has not
     * replaced yet, or the trailing slot when the words follow them all. */
    private static getVariantIndexOf(
        fromIndex: number,
        matches: readonly (SpeechWord | null)[],
        variants: readonly (readonly TrackWord[])[],
        sourceId: string,
    ): number {
        for (let index = fromIndex; index < matches.length; index += 1) {
            const slot = variants[index];
            if (matches[index] === null && !slot.some((variant) => variant.sourceId === sourceId)) {
                return index;
            }
        }

        return matches.length;
    }
}
