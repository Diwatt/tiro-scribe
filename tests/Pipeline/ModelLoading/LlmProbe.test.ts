import type { AppLogger } from '@/Core/AppLogger';
import { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import { LlmProbe, LlmProbePhase } from '@/Pipeline/ModelLoading/LlmProbe';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const probePayloadsOf = (logger: AppLogger): Array<Record<string, unknown>> =>
    (logger.info as jest.Mock).mock.calls.map((call) =>
        JSON.parse(String(call[0]).slice(LlmProbe.PREFIX.length + 1)) as Record<string, unknown>,
    );

describe(LlmProbe, () => {
    it('rounds the generation rates to one decimal and reports the total time', () => {
        const logger = makeLogger();
        const probe = new LlmProbe(logger);

        probe.logGeneration(
            LlmProbePhase.SinglePass,
            { durationMs: 250, numTokens: 100, prefill: { durationMs: 300, numTokens: 100 } } as never,
            101,
        );

        expect(probePayloadsOf(logger)).toEqual([
            {
                event: 'llm_generate',
                phase: 'single_pass',
                promptTokens: 100,
                outputTokens: 100,
                prefillMs: 300,
                decodeMs: 250,
                totalMs: 550,
                prefillTokPerSec: 333.3,
                decodeMsPerTok: 2.5,
                hitCeiling: false,
            },
        ]);
    });

    it('guards the rates when the durations or the token counts are zero', () => {
        const logger = makeLogger();
        const probe = new LlmProbe(logger);

        probe.logGeneration(
            LlmProbePhase.Map,
            { durationMs: 2, numTokens: 0, prefill: { durationMs: 0, numTokens: 0 } } as never,
            10,
        );

        expect(probePayloadsOf(logger)[0]).toMatchObject({
            prefillTokPerSec: 0,
            decodeMsPerTok: 0,
            hitCeiling: false,
        });
    });

    it('flags the hit ceiling at the exact token cap', () => {
        const logger = makeLogger();
        const probe = new LlmProbe(logger);

        probe.logGeneration(
            LlmProbePhase.Reduce,
            { durationMs: 10, numTokens: 100, prefill: { durationMs: 200, numTokens: 300 } } as never,
            100,
        );

        expect(probePayloadsOf(logger)[0]).toMatchObject({ hitCeiling: true });
    });

    it('logs a model load with the catalogue variant and the decimal megabytes', () => {
        const logger = makeLogger();
        const probe = new LlmProbe(logger);

        probe.logModelLoad(
            'embedding',
            false,
            12,
            34,
            new DeviceMemory(3_000_000_000, 8_000_000_000, false, false),
        );

        expect(probePayloadsOf(logger)).toEqual([
            {
                event: 'model_load',
                capability: 'embedding',
                modelId: 'paraphrase-multilingual-minilm-l12-v2',
                wasWarm: false,
                unloadMs: 12,
                loadMs: 34,
                availableRamBeforeMb: 3000,
                availableRamAfterMb: null,
            },
        ]);
    });

    it('logs a model unload with its duration', () => {
        const logger = makeLogger();
        const probe = new LlmProbe(logger);

        probe.logModelUnload('llm', 7);

        expect(probePayloadsOf(logger)).toEqual([
            { event: 'model_unload', capability: 'llm', modelId: 'gemma-4-e2b', unloadMs: 7 },
        ]);
    });

    it('ignores a capability outside llm and embedding', () => {
        const logger = makeLogger();
        const probe = new LlmProbe(logger);

        probe.logModelLoad('asr', false, null, 5, null);
        probe.logModelUnload('asr', 5);

        expect(logger.info).not.toHaveBeenCalled();
    });

    it('stays silent without a logger', () => {
        const probe = LlmProbe.silent();

        expect(() => probe.logModelUnload('llm', 5)).not.toThrow();
    });
});
