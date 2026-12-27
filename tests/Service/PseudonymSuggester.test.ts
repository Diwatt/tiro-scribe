import type { AppLogger } from '@/Core/AppLogger';
import { InsufficientMemoryException } from '@/Exception';
import { LlmJsonReplyReader } from '@/InferenceModel/Llm/LlmJsonReplyReader';
import { LlmRunner } from '@/InferenceModel/Llm/LlmRunner';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { ModelCache, SystemDeviceStateReader } from '@/Pipeline';
import type { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import { PseudonymPrompt } from '@/Service/PseudonymPrompt';
import { PseudonymSuggester } from '@/Service/PseudonymSuggester';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const GENERATION_STATS = {
    prefill: { numTokens: 120 },
    numTokens: 24,
    durationMs: 800,
} as never;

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
}

const makeSuggester = (reply = '{"names":["The wolf man","The open door","The long winter"]}'): SuggesterMocks => {
    const generatePrompt = jest.fn(async (_system: string, _user: string, _config: unknown, onToken?: (token: string) => void) => {
        onToken?.(reply);

        return GENERATION_STATS;
    });
    const modelConfigResolver = { isInstalled: jest.fn(async () => true) };
    const reservedModels = {
        get: jest.fn(() => ({ getRunner: () => ({ generatePrompt }) })),
    } as unknown as ReservedModels;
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
        new PseudonymPrompt(),
        new LlmJsonReplyReader(),
        logger,
    );

    return { suggester, modelConfigResolver, modelCache, logger, generatePrompt };
};

describe('PseudonymSuggester', () => {
    it('returns no proposal without a summary, without touching any model', async () => {
        const { suggester, modelConfigResolver } = makeSuggester();

        expect(await suggester.suggest('   ')).toEqual([]);
        expect(modelConfigResolver.isInstalled).not.toHaveBeenCalled();
    });

    it('returns no proposal when the llm model is not installed', async () => {
        const { suggester, modelConfigResolver, modelCache } = makeSuggester();
        modelConfigResolver.isInstalled.mockResolvedValue(false);

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
        expect(modelConfigResolver.isInstalled).toHaveBeenCalledWith(LlmRunner.CAPABILITY);
        expect(modelCache.load).not.toHaveBeenCalled();
    });

    it('returns no proposal when the model cache refuses the memory budget', async () => {
        const { suggester, modelCache } = makeSuggester();
        modelCache.load.mockRejectedValue(new InsufficientMemoryException('not enough memory'));

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
        expect(modelCache.reserve).not.toHaveBeenCalled();
    });

    it('frees every other capability and releases its reservation after the call', async () => {
        const { suggester, modelCache } = makeSuggester();

        await suggester.suggest('The patient sleeps badly.');

        expect(modelCache.freeExcept).toHaveBeenCalledWith([LlmRunner.CAPABILITY]);
        expect(modelCache.reserve).toHaveBeenCalledWith(PseudonymSuggester.RESERVATION_OWNER, [LlmRunner.CAPABILITY]);
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(PseudonymSuggester.RESERVATION_OWNER);
        expect(modelCache.freeUnreserved).toHaveBeenCalledTimes(1);
    });

    it('returns the three proposed names', async () => {
        const { suggester, generatePrompt } = makeSuggester();

        const names = await suggester.suggest('The patient sleeps badly.');

        expect(names).toEqual(['The wolf man', 'The open door', 'The long winter']);
        expect(generatePrompt).toHaveBeenCalledWith(
            new PseudonymPrompt().getSystemPrompt(),
            new PseudonymPrompt().getUserPrompt('The patient sleeps badly.'),
            expect.objectContaining({ enableThinking: false, maxNewTokens: PseudonymSuggester.MAX_NEW_TOKENS }),
            expect.any(Function),
        );
    });

    it('returns no proposal when the generation fails, still releasing the reservation', async () => {
        const { suggester, generatePrompt, modelCache } = makeSuggester();
        generatePrompt.mockRejectedValue(new Error('runner exploded'));

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(PseudonymSuggester.RESERVATION_OWNER);
    });

    it('ignores prose around the json object', async () => {
        const { suggester } = makeSuggester(
            'Voici trois propositions :\n{"names":["The wolf man","The open door","The long winter"]}\nBonne séance.',
        );

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([
            'The wolf man',
            'The open door',
            'The long winter',
        ]);
    });

    it('returns no proposal on an empty reply', async () => {
        const { suggester } = makeSuggester('');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('returns no proposal on an unreadable json reply', async () => {
        const { suggester } = makeSuggester('{"names": not json}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a proposition naming a proper noun after its first word', async () => {
        const { suggester } = makeSuggester('{"names":["l\'homme aux Loups","The open door","The long winter"]}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a proposition carrying digits', async () => {
        const { suggester } = makeSuggester('{"names":["The wolf man 2","The open door","The long winter"]}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a proposition with a single word', async () => {
        const { suggester } = makeSuggester('{"names":["Winter","The open door","The long winter"]}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a proposition longer than four words', async () => {
        const { suggester } = makeSuggester('{"names":["The wolf under the moon","The open door","The long winter"]}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a proposition longer than the memorable label limit', async () => {
        const longName = 'a'.repeat(61);
        const { suggester } = makeSuggester(`{"names":["${longName}","The open door","The long winter"]}`);

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects duplicated propositions', async () => {
        const { suggester } = makeSuggester('{"names":["The wolf man","The wolf man","The long winter"]}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a list with fewer than three names', async () => {
        const { suggester } = makeSuggester('{"names":["The wolf man","The open door"]}');

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });

    it('rejects a payload carrying extra keys', async () => {
        const { suggester } = makeSuggester(
            '{"names":["The wolf man","The open door","The long winter"],"identity":"John Doe"}',
        );

        expect(await suggester.suggest('The patient sleeps badly.')).toEqual([]);
    });
});
