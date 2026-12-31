import type { SpeechWord } from 'on-device-speech';
import type { SpeechTurn } from '@/Entity';
import type { Track } from './Value/Track';

/**
 * UnclaimedWordCollection - the words of one track no reference turn has claimed yet. A word is claimed
 * only once matched, so a boundary shift neither steals it from the next turn nor lets two turns read it.
 */
export class UnclaimedWordCollection {
    /** How far around a turn a track word may fall: the engines disagree on
     * boundaries, not on word positions. */
    public static readonly WINDOW_MARGIN_MS = 500;

    private readonly claimedWords = new Set<SpeechWord>();
    private readonly words: readonly SpeechWord[];

    private constructor(words: readonly SpeechWord[]) {
        this.words = words;
    }

    public static forTrack(track: Track): UnclaimedWordCollection {
        const words = track.statements.flatMap((statement) => [...statement.words]);

        return new UnclaimedWordCollection(words.sort((first, second) => first.startMs - second.startMs));
    }

    public claim(words: readonly SpeechWord[]): void {
        for (const word of words) {
            this.claimedWords.add(word);
        }
    }

    /** The unclaimed words whose span reaches the turn widened by WINDOW_MARGIN_MS on each side. */
    public findNear(referenceTurn: SpeechTurn): SpeechWord[] {
        const windowStartMs = referenceTurn.startTime - UnclaimedWordCollection.WINDOW_MARGIN_MS;
        const windowEndMs = referenceTurn.endTime + UnclaimedWordCollection.WINDOW_MARGIN_MS;
        const words: SpeechWord[] = [];
        for (const word of this.words) {
            if (word.startMs >= windowEndMs) {
                break;
            }
            if (word.endMs > windowStartMs && !this.claimedWords.has(word)) {
                words.push(word);
            }
        }

        return words;
    }
}
