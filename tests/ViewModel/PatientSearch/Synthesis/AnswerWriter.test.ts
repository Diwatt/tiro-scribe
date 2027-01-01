import type { AppLogger } from '@/Core/AppLogger';
import { LlmRunner } from '@/InferenceModel';
import type { ModelCache, SystemDeviceStateReader } from '@/Pipeline';
import type { LlmProbe } from '@/Pipeline/ModelLoading/LlmProbe';
import { LlmProbePhase } from '@/Pipeline/ModelLoading/LlmProbe';
import { PromptLanguage } from '@/Pipeline';
import { AnswerParser } from '@/ViewModel/PatientSearch/Synthesis/AnswerParser';
import { AnswerPrompt } from '@/Pipeline';
import { AnswerWriter } from '@/ViewModel/PatientSearch/Synthesis/AnswerWriter';

const STATS = { durationMs: 500, numTokens: 12, prefill: { durationMs: 100, numTokens: 40 } };

interface WriterOptions {
    generateError?: Error;
    onGenerate?: (controller: AbortController, runner: { stop: jest.Mock }) => void;
}

const makeWriter = (options: WriterOptions = {}) => {
    const controller = new AbortController();
    const runner = {
        stop: jest.fn(),
        generatePrompt: jest.fn(
            async (_system: string, _user: string, _config: unknown, onToken: (token: string) => void) => {
                options.onGenerate?.(controller, runner);
                if (options.generateError !== undefined) {
                    throw options.generateError;
                }
                onToken('[1] Le patient a parlé de son sommeil.');

                return STATS;
            },
        ),
    };
    const models = { get: jest.fn(() => ({ getRunner: () => runner })) };
    const modelCache = {
        freeExcept: jest.fn(async () => undefined),
        freeUnreserved: jest.fn(async () => undefined),
        load: jest.fn(async () => undefined),
        releaseReservations: jest.fn(),
        reserve: jest.fn(() => models),
    };
    const deviceStateReader = { read: jest.fn(async () => ({ memory: null })) };
    const probe = { logGeneration: jest.fn() };
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() };
    const writer = new AnswerWriter(
        modelCache as unknown as ModelCache,
        deviceStateReader as unknown as SystemDeviceStateReader,
        new AnswerPrompt(new PromptLanguage()),
        new AnswerParser(),
        probe as unknown as LlmProbe,
        logger as unknown as AppLogger,
    );

    return { writer, controller, modelCache, models, probe, runner, logger };
};

describe('AnswerWriter', () => {
    it('reserves the llm, writes from the sources and answers the parsed sentences', async () => {
        const { writer, controller, modelCache, runner, probe } = makeWriter();
        const onWriting = jest.fn();

        const sentences = await writer.write(['Premier résumé'], 'fr', controller.signal, onWriting);

        expect(sentences.map((sentence) => [sentence.sourceNumber, sentence.text])).toEqual([
            [1, 'Le patient a parlé de son sommeil.'],
        ]);
        expect(modelCache.freeExcept).toHaveBeenCalledWith([LlmRunner.CAPABILITY]);
        expect(modelCache.load).toHaveBeenCalledWith(expect.anything(), null);
        expect(modelCache.reserve).toHaveBeenCalledWith(AnswerWriter.RESERVATION_OWNER, [LlmRunner.CAPABILITY]);
        expect(onWriting).toHaveBeenCalledTimes(1);
        expect(runner.generatePrompt).toHaveBeenCalledWith(
            expect.any(String),
            expect.any(String),
            AnswerWriter.SETTINGS.getConfig(),
            expect.any(Function),
        );
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(AnswerWriter.RESERVATION_OWNER);
        expect(modelCache.freeUnreserved).toHaveBeenCalledTimes(1);
        expect(probe.logGeneration).toHaveBeenCalledWith(
            LlmProbePhase.Synthesis,
            STATS,
            AnswerWriter.SETTINGS.maxNewTokens,
        );
    });

    it('hands the numbered sources and the system prompt to the runner', async () => {
        const { writer, controller, runner } = makeWriter();
        runner.generatePrompt.mockImplementation(async (_system, _user, _config, onToken: (token: string) => void) => {
            onToken('[1] Le patient a parlé de son sommeil.');

            return STATS;
        });

        const sentences = await writer.write(['Premier résumé', 'Second résumé'], 'fr', controller.signal, () => undefined);

        expect(sentences.map((sentence) => [sentence.sourceNumber, sentence.text])).toEqual([
            [1, 'Le patient a parlé de son sommeil.'],
        ]);
        const [system, user] = runner.generatePrompt.mock.calls[0] as [string, string, unknown, unknown];
        expect(system).toContain('French');
        expect(user).toContain('[1] Premier résumé');
        expect(user).toContain('[2] Second résumé');
    });

    it('touches no model and answers nothing when the signal is already aborted', async () => {
        const { writer, modelCache, runner } = makeWriter();
        const controller = new AbortController();
        controller.abort();

        const sentences = await writer.write(['Premier résumé'], 'fr', controller.signal, () => undefined);

        expect(sentences).toEqual([]);
        expect(modelCache.freeExcept).not.toHaveBeenCalled();
        expect(runner.generatePrompt).not.toHaveBeenCalled();
    });

    it('touches no model and answers nothing without any source text', async () => {
        const { writer, modelCache } = makeWriter();

        const sentences = await writer.write([], 'fr', new AbortController().signal, () => undefined);

        expect(sentences).toEqual([]);
        expect(modelCache.freeExcept).not.toHaveBeenCalled();
    });

    it('stops the runner and answers nothing when the signal aborts during the write', async () => {
        const { writer, controller, runner } = makeWriter({
            onGenerate: (writerController, writerRunner) => {
                writerController.abort();
                expect(writerRunner.stop).toHaveBeenCalled();
            },
        });
        runner.generatePrompt.mockImplementation(async () => {
            controller.abort();

            return STATS;
        });

        const sentences = await writer.write(['Premier résumé'], 'fr', controller.signal, () => undefined);

        expect(sentences).toEqual([]);
        expect(runner.stop).toHaveBeenCalledTimes(1);
    });

    it('releases the reservation when the generation fails', async () => {
        const { writer, controller, modelCache } = makeWriter({ generateError: new Error('llm down') });

        await expect(
            writer.write(['Premier résumé'], 'fr', controller.signal, () => undefined),
        ).rejects.toThrow('llm down');

        expect(modelCache.releaseReservations).toHaveBeenCalledWith(AnswerWriter.RESERVATION_OWNER);
        expect(modelCache.freeUnreserved).toHaveBeenCalledTimes(1);
    });
});
