import { LlmBundle, LlmRunnerLoader } from '@/InferenceModel';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

const mockLoadModel = jest.fn();
const mockLoadTokenizer = jest.fn();
const mockWrapAsync = jest.fn((fn: (...args: unknown[]) => unknown) => async (...args: unknown[]) => fn(...args));

jest.mock('react-native-executorch', () => ({
    loadModel: (...args: unknown[]) => mockLoadModel(...args),
    nlp: { loadTokenizer: (...args: unknown[]) => mockLoadTokenizer(...args) },
    wrapAsync: (fn: (...args: unknown[]) => unknown) => mockWrapAsync(fn),
}));

const mockTextRunnerCreate = jest.fn();

jest.mock('@/InferenceModel/Llm/LlmTextRunner', () => ({
    LlmTextRunner: jest.fn().mockImplementation((...args: unknown[]) => mockTextRunnerCreate(...args)),
}));

const BUNDLE = new LlmBundle('/Documents/model.pte', '/Documents/tokenizer.json', '/Documents/tokenizer_config.json');

const makeModel = (): { dispose: jest.Mock; kind: string } => ({ dispose: jest.fn(), kind: 'model' });
const makeTokenizer = (): { dispose: jest.Mock; kind: string } => ({ dispose: jest.fn(), kind: 'tokenizer' });

describe(LlmRunnerLoader, () => {
    beforeEach(() => {
        mockTextRunnerCreate.mockReset();
        mockWrapAsync.mockClear();
    });

    it('loads the model and the tokenizer with the bundle paths and hands them to the text runner', async () => {
        const model = makeModel();
        const tokenizer = makeTokenizer();
        const textRunner = { tag: 'text-runner' };
        mockLoadModel.mockReturnValue(model);
        mockLoadTokenizer.mockReturnValue(tokenizer);
        mockTextRunnerCreate.mockReturnValue(textRunner);
        const loader = new LlmRunnerLoader();

        const runner = await loader.load(BUNDLE);

        expect(mockLoadModel).toHaveBeenCalledWith('/Documents/model.pte');
        expect(mockLoadTokenizer).toHaveBeenCalledWith('/Documents/tokenizer.json');
        expect(mockWrapAsync).toHaveBeenCalledTimes(2);
        expect(mockTextRunnerCreate).toHaveBeenCalledWith(model, tokenizer);
        expect(runner).toBe(textRunner);
    });

    it('propagates a native model load failure without touching the tokenizer', async () => {
        mockLoadModel.mockImplementation(() => {
            throw new Error('unsupported schema');
        });
        const loader = new LlmRunnerLoader();

        await expect(loader.load(BUNDLE)).rejects.toThrow('unsupported schema');
        expect(mockLoadTokenizer).not.toHaveBeenCalled();
    });

    it('disposes the model when the tokenizer load fails', async () => {
        const model = makeModel();
        mockLoadModel.mockReturnValue(model);
        mockLoadTokenizer.mockImplementation(() => {
            throw new Error('tokenizer.json is invalid');
        });
        const loader = new LlmRunnerLoader();

        await expect(loader.load(BUNDLE)).rejects.toThrow('tokenizer.json is invalid');
        expect(model.dispose).toHaveBeenCalledTimes(1);
    });

    it('disposes the model and the tokenizer when the runner rejects the model schema', async () => {
        const model = makeModel();
        const tokenizer = makeTokenizer();
        mockLoadModel.mockReturnValue(model);
        mockLoadTokenizer.mockReturnValue(tokenizer);
        mockTextRunnerCreate.mockImplementation(() => {
            throw new Error('Schema mismatch');
        });
        const loader = new LlmRunnerLoader();

        await expect(loader.load(BUNDLE)).rejects.toThrow('Schema mismatch');
        expect(model.dispose).toHaveBeenCalledTimes(1);
        expect(tokenizer.dispose).toHaveBeenCalledTimes(1);
    });
});
