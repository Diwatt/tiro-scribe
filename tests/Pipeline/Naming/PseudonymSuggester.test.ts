import type { AppLogger } from '@/Core/AppLogger';
import { InsufficientMemoryException } from '@/Exception';
import { LlmRunner } from '@/InferenceModel/Llm/LlmRunner';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { ModelCache, SystemDeviceStateReader } from '@/Pipeline';
import { LlmProbe } from '@/Pipeline/ModelLoading/LlmProbe';
import type { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { PseudonymPrompt } from '@/Pipeline/Naming/PseudonymPrompt';
import { PseudonymSuggester } from '@/Pipeline/Naming/PseudonymSuggester';
import { SymbolicNameChecker } from '@/Pipeline/Naming/SymbolicNameChecker';
import { PromptLanguage } from '@/Pipeline/PromptLanguage';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const GENERATION_STATS = {
    prefill: { durationMs: 300, numTokens: 120 },
    numTokens: 24,
    durationMs: 800,
} as never;

const REPLY = 'The wolf man\nThe open door\nThe long winter\nA quiet shore\nA long winter walk';

interface SuggesterMocks {
    suggester: PseudonymSuggester;
    modelConfigResolver: { isInstalled: jest.Mock };
    modelCache: {
        freeExcept: jest.Mock;
        load: jest.Mock;
        reserve: jest.Mock;
        releaseReservations: jest.Mock;
        freeUnreserved: jest.Mock;
    };
    logger: AppLogger;
    generatePrompt: jest.Mock;
    runner: { generatePrompt: jest.Mock; stop: jest.Mock };
}

const makeSuggester = (reply = REPLY): SuggesterMocks => {
    const generatePrompt = jest.fn(async (_system: string, _user: string, _config: unknown, onToken?: (token: string) => void) => {
        onToken?.(reply);

        return GENERATION_STATS;
    });
    const modelConfigResolver = { isInstalled: jest.fn(async () => true) };
    const runner = { generatePrompt, stop: jest.fn() };
    const reservedModels = {
        get: jest.fn(() => ({ getRunner: () => runner })),
    } as unknown as ReservedModelCollection;
    const modelCache = {
        freeExcept: jest.fn(async () => {}),
        load: jest.fn(async () => {}),
        reserve: jest.fn(() => reservedModels),
        releaseReservations: jest.fn(),
        freeUnreserved: jest.fn(async () => {}),
    };
    const deviceStateReader = { read: jest.fn(async () => ({ memory: null })) };
    const logger = makeLogger();
    const suggester = new PseudonymSuggester(
        modelConfigResolver as unknown as ModelConfigResolver,
        modelCache as unknown as ModelCache,
        deviceStateReader as unknown as SystemDeviceStateReader,
        new PseudonymPrompt(new PromptLanguage()),
        new SymbolicNameChecker(new PromptLanguage()),
        new LlmProbe(logger),
        logger,
    );

    return { suggester, modelConfigResolver, modelCache, logger, generatePrompt, runner };
};

describe('PseudonymSuggester', () => {
    it('returns no proposal without a summary, without touching any model', async () => {
        const { suggester, modelConfigResolver } = makeSuggester();

        expect(await suggester.suggest('   ', 'en')).toEqual([]);
        expect(modelConfigResolver.isInstalled).not.toHaveBeenCalled();
    });

    it('returns no proposal when the llm model is not installed', async () => {
        const { suggester, modelConfigResolver, modelCache } = makeSuggester();
        modelConfigResolver.isInstalled.mockResolvedValue(false);

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual([]);
        expect(modelConfigResolver.isInstalled).toHaveBeenCalledWith(LlmRunner.CAPABILITY);
        expect(modelCache.load).not.toHaveBeenCalled();
    });

    it('returns no proposal when the model cache refuses the memory budget', async () => {
        const { suggester, modelCache } = makeSuggester();
        modelCache.load.mockRejectedValue(new InsufficientMemoryException('not enough memory'));

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual([]);
        expect(modelCache.reserve).not.toHaveBeenCalled();
    });

    it('frees every other capability and releases its reservation after the call', async () => {
        const { suggester, modelCache } = makeSuggester();

        await suggester.suggest('The patient sleeps badly.', 'en');

        expect(modelCache.freeExcept).toHaveBeenCalledWith([LlmRunner.CAPABILITY]);
        expect(modelCache.reserve).toHaveBeenCalledWith(PseudonymSuggester.RESERVATION_OWNER, [LlmRunner.CAPABILITY]);
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(PseudonymSuggester.RESERVATION_OWNER);
        expect(modelCache.freeUnreserved).toHaveBeenCalledTimes(1);
    });

    it('probes the pseudonym generation with its phase and numeric timings', async () => {
        const { suggester, logger } = makeSuggester();

        await suggester.suggest('The patient sleeps badly.', 'en');

        const line = (logger.info as jest.Mock).mock.calls
            .map((call) => String(call[0]))
            .find((candidate) => candidate.startsWith(LlmProbe.PREFIX));
        expect(JSON.parse(String(line).slice(LlmProbe.PREFIX.length + 1))).toMatchObject({
            event: 'llm_generate',
            phase: 'pseudonym',
            promptTokens: 120,
            outputTokens: 24,
            prefillMs: 300,
            decodeMs: 800,
            totalMs: 1100,
            prefillTokPerSec: 400,
            decodeMsPerTok: 33.3,
            hitCeiling: false,
        });
        expect(String(line)).not.toContain('The patient sleeps badly.');
    });

    it('returns the first three valid images of the reply', async () => {
        const { suggester, generatePrompt } = makeSuggester();

        const names = await suggester.suggest('The patient sleeps badly.', 'en');

        expect(names).toEqual(['The wolf man', 'The open door', 'The long winter']);
        expect(generatePrompt).toHaveBeenCalledWith(
            new PseudonymPrompt(new PromptLanguage()).getSystemPrompt('en'),
            new PseudonymPrompt(new PromptLanguage()).getUserPrompt('The patient sleeps badly.'),
            expect.objectContaining({ enableThinking: false, maxNewTokens: PseudonymSuggester.MAX_NEW_TOKENS }),
            expect.any(Function),
        );
    });

    it('asks the model for names in the summary language', async () => {
        const { suggester, generatePrompt } = makeSuggester('Invisible cœur en prière\nOuverte la porte\nLong est l\'hiver');

        const names = await suggester.suggest('Le patient dort mal.', 'fr');

        expect(generatePrompt).toHaveBeenCalledWith(
            expect.stringContaining('suggest 6 short images in French'),
            new PseudonymPrompt(new PromptLanguage()).getUserPrompt('Le patient dort mal.'),
            expect.anything(),
            expect.any(Function),
        );
        expect(names).toEqual(['Invisible cœur en prière', 'Ouverte la porte', 'Long est l\'hiver']);
    });

    it('ignores a reply line carrying list markers, quotes or a final period', async () => {
        const { suggester } = makeSuggester('- The wolf man\n"The open door"\nThe long winter.\nThe quiet shore');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual(['The quiet shore']);
    });

    it('skips a duplicated image and keeps its first spelling', async () => {
        const { suggester } = makeSuggester('The wolf man\nthe wolf man\nThe open door\nThe long winter');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual([
            'The wolf man',
            'The open door',
            'The long winter',
        ]);
    });

    it('keeps the valid images when fewer than three survive', async () => {
        const { suggester } = makeSuggester('Winter\nThe wolf man\nThe open door 2');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual(['The wolf man']);
    });

    it('rejects an image naming a word capitalized mid-sentence in the summary', async () => {
        const { suggester } = makeSuggester('Marie au jardin\nThe open door\nThe long winter');

        expect(await suggester.suggest('The patient speaks about Marie and her garden.', 'fr')).toEqual([
            'The open door',
            'The long winter',
        ]);
    });

    it('rejects an image with an uppercase word after the first', async () => {
        const { suggester } = makeSuggester("l'homme aux Loups\nThe open door\nThe long winter");

        expect(await suggester.suggest('The patient sleeps badly.', 'fr')).toEqual(['The open door', 'The long winter']);
    });

    it('rejects an image carrying digits', async () => {
        const { suggester } = makeSuggester('The wolf man 2\nThe open door\nThe long winter');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual(['The open door', 'The long winter']);
    });

    it('rejects a single-word image', async () => {
        const { suggester } = makeSuggester('Winter\nThe open door\nThe long winter');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual(['The open door', 'The long winter']);
    });

    it('rejects an image longer than four words', async () => {
        const { suggester } = makeSuggester('The wolf under the moon\nThe open door\nThe long winter');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual(['The open door', 'The long winter']);
    });

    it('rejects an image longer than the memorable label limit', async () => {
        const longName = 'a'.repeat(61);
        const { suggester } = makeSuggester(`${longName}\nThe open door\nThe long winter`);

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual(['The open door', 'The long winter']);
    });

    it('accepts capitalised German common nouns and skips the capitalisation heuristics there', async () => {
        const { suggester } = makeSuggester('Der ruhige Garten\nDie offene Tür\nDer lange Winter');

        expect(await suggester.suggest('Der Patient sprach über Garten und Ruhe.', 'de')).toEqual([
            'Der ruhige Garten',
            'Die offene Tür',
            'Der lange Winter',
        ]);
    });

    it('applies the capitalisation heuristic in French', async () => {
        const { suggester } = makeSuggester('Der ruhige Garten\nDie offene Tür\nDer lange Winter');

        expect(await suggester.suggest('Der Patient sprach über Garten und Ruhe.', 'fr')).toEqual([]);
    });

    it('returns no proposal on an empty reply', async () => {
        const { suggester } = makeSuggester('');

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual([]);
    });

    it('suggests on a runner the caller already reserved without touching the model cache', async () => {
        const { suggester, modelCache, generatePrompt, runner } = makeSuggester();

        const names = await suggester.suggestOnRunner(runner as unknown as LlmRunner, 'The patient sleeps badly.', 'en');

        expect(names).toEqual(['The wolf man', 'The open door', 'The long winter']);
        expect(generatePrompt).toHaveBeenCalledTimes(1);
        expect(modelCache.load).not.toHaveBeenCalled();
        expect(modelCache.reserve).not.toHaveBeenCalled();
    });

    it('returns no proposal on the reserved runner without a summary', async () => {
        const { suggester, generatePrompt, runner } = makeSuggester();

        expect(await suggester.suggestOnRunner(runner as unknown as LlmRunner, '   ', 'en')).toEqual([]);
        expect(generatePrompt).not.toHaveBeenCalled();
    });

    it('returns no proposal on the reserved runner when the signal is already aborted', async () => {
        const { suggester, generatePrompt, runner } = makeSuggester();
        const controller = new AbortController();
        controller.abort();

        expect(
            await suggester.suggestOnRunner(runner as unknown as LlmRunner, 'The patient sleeps badly.', 'en', controller.signal),
        ).toEqual([]);
        expect(generatePrompt).not.toHaveBeenCalled();
    });

    it('stops the reserved runner and drops the reply when aborted mid-generation', async () => {
        const { suggester, generatePrompt, runner } = makeSuggester();
        const controller = new AbortController();
        generatePrompt.mockImplementationOnce(async (_system: string, _user: string, _config: unknown, onToken?: (token: string) => void) => {
            controller.abort();
            onToken?.(REPLY);

            return GENERATION_STATS;
        });

        expect(
            await suggester.suggestOnRunner(runner as unknown as LlmRunner, 'The patient sleeps badly.', 'en', controller.signal),
        ).toEqual([]);
        expect(runner.stop).toHaveBeenCalledTimes(1);
    });

    it('returns no proposal when the reserved runner fails', async () => {
        const { suggester, generatePrompt, runner } = makeSuggester();
        generatePrompt.mockRejectedValue(new Error('runner exploded'));

        expect(await suggester.suggestOnRunner(runner as unknown as LlmRunner, 'The patient sleeps badly.', 'en')).toEqual([]);
    });

    it('returns no proposal when the generation fails, still releasing the reservation', async () => {
        const { suggester, generatePrompt, modelCache } = makeSuggester();
        generatePrompt.mockRejectedValue(new Error('runner exploded'));

        expect(await suggester.suggest('The patient sleeps badly.', 'en')).toEqual([]);
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(PseudonymSuggester.RESERVATION_OWNER);
    });
});
