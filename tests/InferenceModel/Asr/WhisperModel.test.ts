import { ExecuTorchException } from '@/Exception';
import { GrammarState, WhisperModel } from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../helpers/WhisperTestBackend';

const NB_MEMORY_SLOTS = 256;
const ENCODER_PATH = '/tmp/whisper-turbo-encode.pte';
const STATE_PATH = '/tmp/whisper-turbo-state.pte';

const makeGrammar = (): GrammarState => new GrammarState(true, false, 50390, false, true);

const makeModel = async (backend: WhisperTestBackend): Promise<WhisperModel> => {
    const model = new WhisperModel(backend);
    await model.load(ENCODER_PATH, STATE_PATH);

    return model;
};

describe(WhisperModel, () => {
    it('chooses the next token in-graph and hands the five-scalar grammar state to the program', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395];
        const model = await makeModel(backend);

        const decision = model.chooseNextToken(50365, 12, makeGrammar());

        expect(decision.token).toBe(50395);
        expect(decision.logProbability).toBeCloseTo(Math.log(0.9), 5);
        expect(backend.lastGrammarState).not.toBeNull();
        expect(Array.from(backend.lastGrammarState as BigInt64Array).map(Number)).toEqual([1, 0, 50390, 0, 1]);
    });

    it('reuses one decision instance between steps: consume the read before the next call', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395, 400];
        const model = await makeModel(backend);

        const first = model.chooseNextToken(50365, 0, makeGrammar());
        expect(first.token).toBe(50395);

        const second = model.chooseNextToken(50395, 1, makeGrammar());
        expect(second).toBe(first);
        expect(second.token).toBe(400);
        expect(second.logProbability).toBeCloseTo(Math.log(0.9), 5);
    });

    it('refuses a position beyond the program memory', async () => {
        const model = await makeModel(new WhisperTestBackend());

        expect(() => model.chooseNextToken(100, NB_MEMORY_SLOTS, makeGrammar())).toThrow(ExecuTorchException);
    });

    it('rejects a bundle exported without the in-graph policy at load', async () => {
        const backend = new WhisperTestBackend();
        backend.declaresPolicy = false;
        const model = new WhisperModel(backend);

        await expect(model.load(ENCODER_PATH, STATE_PATH)).rejects.toThrow(/decode_step_policy/);
    });
});
