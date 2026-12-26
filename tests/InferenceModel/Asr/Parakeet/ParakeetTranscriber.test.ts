import type { TiroDsp } from 'tiro-dsp';
import { AsrTimedText, AsrTurnResult } from 'tiro-dsp';
import { ParakeetTranscriber } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';

const makeDsp = (turns: readonly AsrTimedText[]): TiroDsp & { buildAsrTurns: jest.Mock } =>
    ({
        buildAsrTurns: jest.fn(
            (tokenPieces: readonly string[], frameIndexes: readonly number[]) =>
                new AsrTurnResult([], turns),
        ),
    }) as unknown as TiroDsp & { buildAsrTurns: jest.Mock };

describe(ParakeetTranscriber, () => {
    const tokenizer = ParakeetTestAssets.tokenizer();
    const setting = ParakeetTestAssets.setting();

    it('places the text pieces on the 80 ms grid and turns them into speech segments', () => {
        const dsp = makeDsp([new AsrTimedText('Bonjour le monde.', 0, 1600)]);
        const transcriber = new ParakeetTranscriber(tokenizer, setting, dsp);

        const segments = transcriber.buildSegments(
            [
                ParakeetTestAssets.PIECE_BONJOUR,
                ParakeetTestAssets.PIECE_LE,
                ParakeetTestAssets.PIECE_MONDE,
                ParakeetTestAssets.PIECE_DOT,
            ],
            [0, 2, 4, 5],
        );

        expect(dsp.buildAsrTurns).toHaveBeenCalledWith(
            ['▁bonjour', '▁le', '▁monde', '.'],
            [0, 2, 4, 5],
        );
        expect(segments).toHaveLength(1);
        expect(segments[0]).toMatchObject({
            startMs: 0,
            endMs: 1600,
            text: 'Bonjour le monde.',
            confidence: ParakeetTranscriber.GREEDY_CONFIDENCE,
        });
    });

    it('skips special, pad, eos, blank and out-of-vocabulary tokens', () => {
        const dsp = makeDsp([new AsrTimedText('Bonjour.', 0, 800)]);
        const transcriber = new ParakeetTranscriber(tokenizer, setting, dsp);

        transcriber.buildSegments(
            [
                ParakeetTestAssets.PIECE_SPECIAL_UNK,
                ParakeetTestAssets.PIECE_PAD,
                ParakeetTestAssets.PIECE_EOS,
                ParakeetTestAssets.BLANK_TOKEN_ID,
                8193,
                ParakeetTestAssets.PIECE_BONJOUR,
                ParakeetTestAssets.PIECE_DOT,
            ],
            [0, 0, 0, 0, 0, 1, 2],
        );

        expect(dsp.buildAsrTurns).toHaveBeenCalledWith(['▁bonjour', '.'], [1, 2]);
    });

    it('skips an entry whose token id or frame index is missing', () => {
        const dsp = makeDsp([]);
        const transcriber = new ParakeetTranscriber(tokenizer, setting, dsp);

        transcriber.buildSegments(
            [undefined as unknown as number, ParakeetTestAssets.PIECE_BONJOUR],
            [0, undefined as unknown as number],
        );

        expect(dsp.buildAsrTurns).toHaveBeenCalledWith([], []);
    });

    it('answers which token ids are text tokens', () => {
        const transcriber = new ParakeetTranscriber(tokenizer, setting, makeDsp([]));

        expect(transcriber.isTextToken(ParakeetTestAssets.PIECE_BONJOUR)).toBe(true);
        expect(transcriber.isTextToken(8193)).toBe(false);
        expect(transcriber.isTextToken(ParakeetTestAssets.BLANK_TOKEN_ID)).toBe(false);
        expect(transcriber.isTextToken(ParakeetTestAssets.PIECE_PAD)).toBe(false);
        expect(transcriber.isTextToken(ParakeetTestAssets.PIECE_EOS)).toBe(false);
        expect(transcriber.isTextToken(ParakeetTestAssets.PIECE_SPECIAL_UNK)).toBe(false);
    });
});
