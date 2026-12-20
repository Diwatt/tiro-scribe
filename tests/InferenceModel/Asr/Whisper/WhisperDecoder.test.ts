import { ExecuTorchException } from '@/Exception';
import { WhisperDecoder, WhisperModel } from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../../helpers/WhisperTestBackend';

const NB_MEMORY_SLOTS = 256;

const makeDecoder = async (backend: WhisperTestBackend): Promise<WhisperDecoder> => {
    const model = new WhisperModel(backend);
    await model.load('/tmp/whisper-turbo-encode.pte', '/tmp/whisper-turbo-state.pte');

    return model.getDecoder();
};

describe(WhisperDecoder, () => {
    it('hands the fed token and position to the program and returns the raw scores', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395];
        const decoder = await makeDecoder(backend);

        const scores = await decoder.computeNextTokenScoreVector(50365, 12);

        expect(scores.getNbTokens()).toBe(51_000);
        expect(scores.values[50395]).toBe(12);
        // the noise floor stays at 0: the pick belongs to the rules, not the model
        expect(scores.values[400]).toBe(0);
    });

    it('reuses one scores buffer between steps: consume the scores before the next call', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395, 400];
        const decoder = await makeDecoder(backend);

        const first = await decoder.computeNextTokenScoreVector(50365, 0);
        const second = await decoder.computeNextTokenScoreVector(50395, 1);

        expect(second.values).toBe(first.values);
        expect(second.values[400]).toBe(12);
    });

    it('allocates no native tensor inside the decode loop', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395, 400, 50395];
        const decoder = await makeDecoder(backend);
        const createdAtLoad = backend.nbCreatedTensors;

        await decoder.computeNextTokenScoreVector(50365, 0);
        await decoder.computeNextTokenScoreVector(50395, 1);
        await decoder.computeNextTokenScoreVector(400, 2);

        expect(backend.nbCreatedTensors).toBe(createdAtLoad);
        expect(backend.nbDisposedTensors).toBe(0);
    });

    it('refuses a position beyond the program memory', async () => {
        const decoder = await makeDecoder(new WhisperTestBackend());

        await expect(decoder.computeNextTokenScoreVector(100, NB_MEMORY_SLOTS)).rejects.toThrow(ExecuTorchException);
    });

    it('memorizes the encodings tensor in the state program on prepareDecoding', async () => {
        const backend = new WhisperTestBackend();
        const decoder = await makeDecoder(backend);
        const encodings = backend.createTensor('float32', [1, 10, 16]);

        await decoder.prepareDecoding(encodings);

        expect(backend.nbMemorizeCalls).toBe(1);
        encodings.dispose();
    });

    it('releases its five step tensors on dispose and refuses to step afterwards', async () => {
        const backend = new WhisperTestBackend();
        const decoder = await makeDecoder(backend);

        decoder.dispose();
        decoder.dispose();

        expect(backend.nbDisposedTensors).toBe(5);
        await expect(decoder.computeNextTokenScoreVector(100, 0)).rejects.toThrow(ExecuTorchException);
    });
});
