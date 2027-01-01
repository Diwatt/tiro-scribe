import type { TiroDsp } from 'tiro-dsp';
import { SpeechSegment } from '../Transcript/SpeechSegment';
import type { ParakeetTokenizer } from './ParakeetTokenizer';
import type { ParakeetUltraSetting } from './Value/ParakeetUltraSetting';

/**
 * ParakeetTranscriber - cuts one segment's decoded TDT tokens into the dated
 * transcript: the text tokens become the pieces the native aligner places on
 * the 80 ms grid and groups into turns (500 ms pause or sentence punctuation),
 * and every turn becomes one SpeechSegment.
 */
export class ParakeetTranscriber {
    public static readonly GREEDY_CONFIDENCE = 1;

    public constructor(
        private readonly tokenizer: ParakeetTokenizer,
        private readonly setting: ParakeetUltraSetting,
        private readonly dsp: TiroDsp,
    ) {}

    public buildSegments(tokenIds: readonly number[], frameIndexes: readonly number[]): SpeechSegment[] {
        const tokenPieces: string[] = [];
        const tokenFrames: number[] = [];
        for (let index = 0; index < tokenIds.length; index++) {
            const tokenId = tokenIds[index];
            const frameIndex = frameIndexes[index];
            if (tokenId === undefined || frameIndex === undefined || !this.isTextToken(tokenId)) {
                continue;
            }
            tokenPieces.push(this.tokenizer.getPiece(tokenId));
            tokenFrames.push(frameIndex);
        }
        const result = this.dsp.buildAsrTurns(tokenPieces, tokenFrames);

        return result.turns.map(
            (turn) => new SpeechSegment(turn.startMs, turn.endMs, turn.text, ParakeetTranscriber.GREEDY_CONFIDENCE),
        );
    }

    public isTextToken(tokenId: number): boolean {
        if (tokenId >= this.setting.decoding.vocabSize) {
            return false;
        }
        if (
            tokenId === this.setting.decoding.blankTokenId ||
            tokenId === this.setting.decoding.padTokenId ||
            tokenId === this.setting.decoding.eosTokenId
        ) {
            return false;
        }

        return !this.tokenizer.isSpecialToken(tokenId);
    }
}
