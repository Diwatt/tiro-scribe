import { File } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { LlmException } from '@/Exception';
import type { LlmChatTemplate, LlmChatTemplateReader, LlmRunnerLoader } from '@/InferenceModel';
import { LlmBundle, LlmRunner } from '@/InferenceModel';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

const MODEL_PATH = '/Documents/models/llm-gemma4-e2b/model.pte';
const TOKENIZER_PATH = '/Documents/models/llm-gemma4-e2b/tokenizer.json';
const TOKENIZER_CONFIG_PATH = '/Documents/models/llm-gemma4-e2b/tokenizer_config.json';

const TOKENIZER_CONFIG_JSON = JSON.stringify({ chat_template: 'template', eos_token: '<eos>' });

const BUNDLE = new LlmBundle(MODEL_PATH, TOKENIZER_PATH, TOKENIZER_CONFIG_PATH);

const PREFILL_STATS = { numTokens: 120, durationMs: 400, tokensPerSecond: 300 };

const GENERATION_STATS = {
    numTokens: 8,
    durationMs: 200,
    tokensPerSecond: 40,
    prefill: PREFILL_STATS,
};

const KV_CACHE_STATE = { maxContextLen: 4_096, pos: 128, remainingTokens: 3_968, usageRatio: 0.03 };

interface FakeTextRunner {
    dispose: jest.Mock;
    generate: jest.Mock;
    getKvCacheState: jest.Mock;
    reset: jest.Mock;
    stop: jest.Mock;
}

function seedTokenizerConfig(): void {
    const file = new File(`file://${TOKENIZER_CONFIG_PATH}`);
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(TOKENIZER_CONFIG_JSON);
}

function makeNativeRunner(): FakeTextRunner {
    return {
        dispose: jest.fn(),
        generate: jest.fn().mockResolvedValue(GENERATION_STATS),
        getKvCacheState: jest.fn().mockReturnValue(KV_CACHE_STATE),
        reset: jest.fn(),
        stop: jest.fn(),
    };
}

function makeChatTemplate(): LlmChatTemplate & {
    dispose: jest.Mock;
    formatPrompt: jest.Mock;
    formatUserPrompt: jest.Mock;
} {
    return {
        dispose: jest.fn(),
        formatPrompt: jest.fn(
            (system: string | null, user: string, _enableThinking?: boolean) =>
                `<system>${system ?? ''}</system><user>${user}</user><assistant>`,
        ),
        formatUserPrompt: jest.fn(
            (message: string, _enableThinking?: boolean) => `<user>${message}</user><assistant>`,
        ),
    } as unknown as LlmChatTemplate & { dispose: jest.Mock; formatPrompt: jest.Mock; formatUserPrompt: jest.Mock };
}

function makeLogger(): AppLogger {
    return { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
}

function makeRunner(
    nativeRunner: FakeTextRunner,
    chatTemplate: LlmChatTemplate,
): { chatTemplateReader: { read: jest.Mock }; runner: LlmRunner; runnerLoader: { load: jest.Mock } } {
    const runnerLoader = { load: jest.fn().mockResolvedValue(nativeRunner) };
    const chatTemplateReader = { read: jest.fn().mockResolvedValue(chatTemplate) };

    return {
        chatTemplateReader,
        runner: new LlmRunner(
            chatTemplateReader as unknown as LlmChatTemplateReader,
            runnerLoader as unknown as LlmRunnerLoader,
            makeLogger(),
        ),
        runnerLoader,
    };
}

describe(LlmRunner, () => {
    beforeEach(() => {
        seedTokenizerConfig();
    });

    it('loads the bundle through the runner loader and builds the chat template', async () => {
        const nativeRunner = makeNativeRunner();
        const chatTemplate = makeChatTemplate();
        const { chatTemplateReader, runner, runnerLoader } = makeRunner(nativeRunner, chatTemplate);

        await runner.load(new LlmBundle(`file://${MODEL_PATH}`, `file://${TOKENIZER_PATH}`, `file://${TOKENIZER_CONFIG_PATH}`));

        expect(chatTemplateReader.read).toHaveBeenCalledWith(TOKENIZER_CONFIG_JSON);
        expect(runnerLoader.load).toHaveBeenCalledWith(BUNDLE);
        expect(runner.isLoaded()).toBe(true);
        expect(runner.getLoadMs()).toBeGreaterThanOrEqual(0);
    });

    it('formats the user message through the template before generating', async () => {
        const nativeRunner = makeNativeRunner();
        const chatTemplate = makeChatTemplate();
        const { runner } = makeRunner(nativeRunner, chatTemplate);
        await runner.load(BUNDLE);

        const stats = await runner.generateChat('Réponds OK.', { maxNewTokens: 4 });

        expect(chatTemplate.formatUserPrompt).toHaveBeenCalledWith('Réponds OK.', undefined);
        expect(nativeRunner.generate).toHaveBeenCalledWith('<user>Réponds OK.</user><assistant>', { maxNewTokens: 4 }, undefined);
        expect(stats).toBe(GENERATION_STATS);
    });

    it('formats the system and user turns before generating', async () => {
        const nativeRunner = makeNativeRunner();
        const chatTemplate = makeChatTemplate();
        const { runner } = makeRunner(nativeRunner, chatTemplate);
        await runner.load(BUNDLE);

        const stats = await runner.generatePrompt('tu résumes', 'bonjour', { enableThinking: false, maxNewTokens: 4 });

        expect(chatTemplate.formatPrompt).toHaveBeenCalledWith('tu résumes', 'bonjour', false);
        expect(nativeRunner.generate).toHaveBeenCalledWith(
            '<system>tu résumes</system><user>bonjour</user><assistant>',
            { enableThinking: false, maxNewTokens: 4 },
            undefined,
        );
        expect(stats).toBe(GENERATION_STATS);
    });

    it('refuses a second load until the runner is disposed', async () => {
        const { runner } = makeRunner(makeNativeRunner(), makeChatTemplate());
        await runner.load(BUNDLE);

        await expect(runner.load(BUNDLE)).rejects.toBeInstanceOf(LlmException);
    });

    it('wraps a load failure in an LlmException', async () => {
        const { runner, runnerLoader } = makeRunner(makeNativeRunner(), makeChatTemplate());
        runnerLoader.load.mockRejectedValue(new Error('unsupported schema'));

        await expect(runner.load(BUNDLE)).rejects.toThrow('unsupported schema');
        expect(runner.isLoaded()).toBe(false);
    });

    it('wraps a missing tokenizer_config.json in an LlmException', async () => {
        const missingBundle = new LlmBundle(MODEL_PATH, TOKENIZER_PATH, '/Documents/missing/tokenizer_config.json');
        const { runner } = makeRunner(makeNativeRunner(), makeChatTemplate());

        await expect(runner.load(missingBundle)).rejects.toBeInstanceOf(LlmException);
    });

    it('refuses to generate before any load', async () => {
        const { runner } = makeRunner(makeNativeRunner(), makeChatTemplate());

        await expect(runner.generateChat('bonjour')).rejects.toBeInstanceOf(LlmException);
        expect(() => runner.getKvCacheState()).toThrow(LlmException);
        expect(() => runner.reset()).toThrow(LlmException);
        expect(() => runner.stop()).toThrow(LlmException);
    });

    it('reads the KV cache state through the native runner', async () => {
        const { runner } = makeRunner(makeNativeRunner(), makeChatTemplate());
        await runner.load(BUNDLE);

        expect(runner.getKvCacheState()).toBe(KV_CACHE_STATE);
    });

    it('resets the KV cache at the given position', async () => {
        const nativeRunner = makeNativeRunner();
        const { runner } = makeRunner(nativeRunner, makeChatTemplate());
        await runner.load(BUNDLE);

        runner.reset(42);

        expect(nativeRunner.reset).toHaveBeenCalledWith(42);
    });

    it('stops the generation through the native runner', async () => {
        const nativeRunner = makeNativeRunner();
        const { runner } = makeRunner(nativeRunner, makeChatTemplate());
        await runner.load(BUNDLE);

        runner.stop();

        expect(nativeRunner.stop).toHaveBeenCalledTimes(1);
    });

    it('disposes the native runner and the chat template once', async () => {
        const nativeRunner = makeNativeRunner();
        const chatTemplate = makeChatTemplate();
        const { runner } = makeRunner(nativeRunner, chatTemplate);
        await runner.load(BUNDLE);

        runner.dispose();
        runner.dispose();

        expect(nativeRunner.dispose).toHaveBeenCalledTimes(1);
        expect(chatTemplate.dispose).toHaveBeenCalledTimes(1);
        expect(runner.isLoaded()).toBe(false);
    });

    it('wraps a native generation failure in an LlmException', async () => {
        const nativeRunner = makeNativeRunner();
        nativeRunner.generate.mockRejectedValue(new Error('kv cache full'));
        const { runner } = makeRunner(nativeRunner, makeChatTemplate());
        await runner.load(BUNDLE);

        await expect(runner.generateChat('bonjour')).rejects.toBeInstanceOf(LlmException);
    });

    it('resets the KV cache before every generation, even after a failure', async () => {
        const nativeRunner = makeNativeRunner();
        nativeRunner.generate.mockRejectedValueOnce(new Error('kv cache full'));
        const { runner } = makeRunner(nativeRunner, makeChatTemplate());
        await runner.load(BUNDLE);

        await expect(runner.generateChat('un')).rejects.toBeInstanceOf(LlmException);
        await runner.generateChat('deux');

        expect(nativeRunner.reset).toHaveBeenCalledTimes(2);
    });

    it('wraps a non-Error load failure in an LlmException', async () => {
        const { runner, runnerLoader } = makeRunner(makeNativeRunner(), makeChatTemplate());
        runnerLoader.load.mockRejectedValue('boom');

        await expect(runner.load(BUNDLE)).rejects.toThrow('boom');
    });
});
