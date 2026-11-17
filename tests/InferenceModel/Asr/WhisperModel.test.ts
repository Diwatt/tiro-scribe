import { ExecuTorchException } from '@/Exception';
import { WhisperModel } from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../helpers/WhisperTestBackend';

const NB_MEMORY_SLOTS = 256;
const ENCODER_PATH = '/tmp/whisper-turbo-encode.pte';
const STATE_PATH = '/tmp/whisper-turbo-state.pte';

const makeModel = async (backend: WhisperTestBackend): Promise<WhisperModel> => {
    const model = new WhisperModel(backend);
    await model.load(ENCODER_PATH, STATE_PATH);

    return model;
};

describe(WhisperModel, () => {
    it('hands the fed token and position to the program and returns the raw scores', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395];
        const model = await makeModel(backend);

        const scores = model.scoreNextTokens(50365, 12);

        expect(scores.getNbTokens()).toBe(51_000);
        expect(scores.values[50395]).toBe(12);
        // the noise floor stays at 0: the pick belongs to the rules, not the model
        expect(scores.values[400]).toBe(0);
    });

    it('reuses one scores buffer between steps: consume the scores before the next call', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395, 400];
        const model = await makeModel(backend);

        const first = model.scoreNextTokens(50365, 0);
        const second = model.scoreNextTokens(50395, 1);

        expect(second.values).toBe(first.values);
        expect(second.values[400]).toBe(12);
    });

    it('refuses a position beyond the program memory', async () => {
        const model = await makeModel(new WhisperTestBackend());

        expect(() => model.scoreNextTokens(100, NB_MEMORY_SLOTS)).toThrow(ExecuTorchException);
    });
});
