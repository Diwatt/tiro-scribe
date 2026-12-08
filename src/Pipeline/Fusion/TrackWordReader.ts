import type { SpeechWord } from 'on-device-speech';
import type { SpeechTurn } from '@/Entity';
import type { Track } from './Value/Track';

/**
 * TrackWordReader - reads one track's words turn after turn: `read(turn)`
 * returns the words whose span reaches the turn's window (±500 ms) and that no
 * earlier turn consumed. A word is consumed only once matched, so a boundary
 * shift neither steals a word from the next turn nor lets two turns read it
 * twice.
 */
export class TrackWordReader {
    /** How far around a turn a track word may fall: the engines disagree on
     * boundaries, not on word positions. */
    public static readonly WINDOW_MARGIN_MS = 500;

    private readonly consumedWords = new Set<SpeechWord>();
    private readonly words: readonly SpeechWord[];

    private constructor(words: readonly SpeechWord[]) {
        this.words = words;
    }

    public static forTrack(track: Track): TrackWordReader {
        const words = track.statements.flatMap((statement) => [...statement.words]);

        return new TrackWordReader(words.sort((first, second) => first.startMs - second.startMs));
    }

    public consume(words: readonly SpeechWord[]): void {
        for (const word of words) {
            this.consumedWords.add(word);
        }
    }

    public read(referenceTurn: SpeechTurn): SpeechWord[] {
        const windowStartMs = referenceTurn.startTime - TrackWordReader.WINDOW_MARGIN_MS;
        const windowEndMs = referenceTurn.endTime + TrackWordReader.WINDOW_MARGIN_MS;
        const words: SpeechWord[] = [];
        for (const word of this.words) {
            if (word.startMs >= windowEndMs) {
                break;
            }
            if (word.endMs > windowStartMs && !this.consumedWords.has(word)) {
                words.push(word);
            }
        }

        return words;
    }
}
