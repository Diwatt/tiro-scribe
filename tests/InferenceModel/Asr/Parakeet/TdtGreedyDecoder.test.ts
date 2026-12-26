import { ParakeetModel, TdtGreedyDecoder } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';
import { ParakeetTestBackend, ParakeetTestEmission } from '../../../helpers/ParakeetTestBackend';

const melValues = (): Float32Array =>
    new Float32Array(ParakeetTestBackend.MEL_FRAMES * ParakeetTestBackend.MEL_BINS);

const makeDecoder = async (
    backend: ParakeetTestBackend,
): Promise<TdtGreedyDecoder> => {
    const setting = ParakeetTestAssets.setting();
    const model = new ParakeetModel(backend);
    await model.load('/bundle/encoder.pte', '/bundle/decoder.pte', '/bundle/joint.pte', setting);

    return new TdtGreedyDecoder(model.getEncoder(), model.getDecoder(), model.getJoint(), setting);
};

describe(TdtGreedyDecoder, () => {
    it('emits tokens on their encoder frames and bounds the loop to the real frames plus the margin', async () => {
        const backend = new ParakeetTestBackend();
        backend.emissions = [
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_BONJOUR, 0),
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_LE, 0),
        ];
        const decoder = await makeDecoder(backend);

        const result = await decoder.decode(melValues(), 80);

        expect(result.tokenIds).toEqual([ParakeetTestAssets.PIECE_BONJOUR, ParakeetTestAssets.PIECE_LE]);
        expect(result.frameIndexes).toEqual([0, 0]);
        // real frames = ceil(80 / 8) = 10, plus END_MARGIN_FRAMES = 2
        expect(result.nbSteps).toBe(14);
        expect(backend.nbJointCalls).toBe(14);
        expect(backend.decoderTokens).toEqual([
            ParakeetTestAssets.DECODER_START_TOKEN_ID,
            ParakeetTestAssets.PIECE_BONJOUR,
            ParakeetTestAssets.PIECE_LE,
        ]);
        expect(result.encodeMs).toBeGreaterThanOrEqual(0);
        expect(result.decodeMs).toBeGreaterThanOrEqual(0);
    });

    it('advances the frame by the emitted duration class', async () => {
        const backend = new ParakeetTestBackend();
        backend.emissions = [
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_BONJOUR, 2),
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_LE, 0),
        ];
        const decoder = await makeDecoder(backend);

        const result = await decoder.decode(melValues(), 80);

        expect(result.tokenIds).toEqual([ParakeetTestAssets.PIECE_BONJOUR, ParakeetTestAssets.PIECE_LE]);
        expect(result.frameIndexes).toEqual([0, 2]);
    });

    it('forces one frame forward after the max symbols per step', async () => {
        const backend = new ParakeetTestBackend();
        backend.emissions = Array.from(
            { length: 11 },
            () => new ParakeetTestEmission(ParakeetTestAssets.PIECE_BONJOUR, 0),
        );
        const decoder = await makeDecoder(backend);

        const result = await decoder.decode(melValues(), 80);

        expect(result.tokenIds).toHaveLength(11);
        expect(result.frameIndexes[9]).toBe(0);
        expect(result.frameIndexes[10]).toBe(1);
    });

    it('resets the decoder state at the start of every segment', async () => {
        const backend = new ParakeetTestBackend();
        backend.emissions = [new ParakeetTestEmission(ParakeetTestAssets.PIECE_BONJOUR, 0)];
        const decoder = await makeDecoder(backend);

        await decoder.decode(melValues(), 80);
        const nbStepsBeforeSecondDecode = backend.decoderHiddenSums.length;
        backend.restartEmissions();

        await decoder.decode(melValues(), 80);

        expect(backend.decoderHiddenSums[nbStepsBeforeSecondDecode]).toBe(0);
    });

    it('caps the loop to the encoder output when the real frames plus the margin exceed it', async () => {
        const backend = new ParakeetTestBackend();
        const decoder = await makeDecoder(backend);

        const result = await decoder.decode(melValues(), ParakeetTestBackend.MEL_FRAMES);

        expect(result.tokenIds).toEqual([]);
        expect(result.nbSteps).toBe(ParakeetTestBackend.NB_ENCODER_FRAMES);
    });

    it('emits nothing on a zero-frame input and still bounds the loop', async () => {
        const backend = new ParakeetTestBackend();
        const decoder = await makeDecoder(backend);

        const result = await decoder.decode(melValues(), 0);

        expect(result.tokenIds).toEqual([]);
        expect(result.nbSteps).toBe(2);
    });
});
