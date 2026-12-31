import { StepKey } from '@/Entity/Value/StepKey';
import { EmbeddingModel, LlmRunner } from '@/InferenceModel';
import type { ModelConfigResolver } from '@/InferenceModel';
import { type EncounterDurationEstimate, EncounterDurationBasis, StepDurationEstimator } from '@/Pipeline';
import type { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';

const makeEstimator = (
    medians: ReadonlyMap<StepKey, number> = new Map(),
    installedCapabilities: readonly string[] = [LlmRunner.CAPABILITY],
): StepDurationEstimator =>
    new StepDurationEstimator(
        { getMedians: jest.fn(async () => medians) } as unknown as StepDurationCalibrationRepository,
        {
            findInstalled: jest.fn(async (capability: string) =>
                installedCapabilities.includes(capability) ? { capability, id: 'model', version: 'v1' } : null,
            ),
        } as unknown as ModelConfigResolver,
    );

const estimateOf = async (
    audioMinutes: number,
    nbPlannedSegments: number,
    nbSpeechTurns: number | null,
    nbSummaryBlocks: number | null,
    estimator: StepDurationEstimator = makeEstimator(),
): Promise<EncounterDurationEstimate> =>
    estimator.estimate(
        new EncounterDurationBasis(audioMinutes * 60_000, nbPlannedSegments, nbSpeechTurns, nbSummaryBlocks),
    );

describe(StepDurationEstimator, () => {
    it('gives an expected duration to every step key of the graph', async () => {
        const estimate = await estimateOf(24, 24, null, null);

        expect([...estimate.expectedMsByStep.keys()].sort()).toEqual(Object.values(StepKey).sort());
    });

    it('weighs the audio steps by the run length and the summary by its blocks', async () => {
        const estimate = await estimateOf(24, 24, 100, 2);

        expect(estimate.getExpectedMs(StepKey.Vad)).toBeCloseTo(24 * 1_700, 6);
        expect(estimate.getExpectedMs(StepKey.Asr)).toBeCloseTo(24 * 15_000, 6);
        expect(estimate.getExpectedMs(StepKey.SpeakerAttribution)).toBeCloseTo(24 * 3_600, 6);
        expect(estimate.getExpectedMs(StepKey.Prosody)).toBe(100 * 700 + 20_000);
        expect(estimate.getExpectedMs(StepKey.EncounterSummary)).toBe(2 * 230_000 + 100_000);
    });

    it('estimates the turns and blocks from the duration before the transcription exists', async () => {
        const estimate = await estimateOf(24, 0, null, null);

        expect(estimate.getExpectedMs(StepKey.Prosody)).toBe(336 * 700 + 20_000);
        expect(estimate.getExpectedMs(StepKey.EncounterSummary)).toBe(4 * 230_000 + 100_000);
    });

    it('omits the merge call on a one-block summary', async () => {
        const estimate = await estimateOf(5, 5, 10, 1);

        expect(estimate.getExpectedMs(StepKey.EncounterSummary)).toBe(230_000);
    });

    it('weighs the summary zero when the llm model is not installed', async () => {
        const estimate = await estimateOf(24, 24, 100, 2, makeEstimator(new Map(), []));

        expect(estimate.getExpectedMs(StepKey.EncounterSummary)).toBe(0);
    });

    it('uses the measured median of the step when one was recorded', async () => {
        const medians = new Map<StepKey, number>([
            [StepKey.Asr, 10_000],
            [StepKey.Vad, 500],
            [StepKey.EncounterSummary, 200_000],
        ]);
        const estimate = await estimateOf(24, 24, 100, 2, makeEstimator(medians));

        expect(estimate.getExpectedMs(StepKey.Asr)).toBe(24 * 10_000);
        expect(estimate.getExpectedMs(StepKey.Vad)).toBe(24 * 500);
        expect(estimate.getExpectedMs(StepKey.EncounterSummary)).toBe(2 * 200_000 + 100_000);
    });

    it('weighs the embedding step only when its model is installed and measured', async () => {
        const medians = new Map<StepKey, number>([[StepKey.EmbeddingIndex, 4_000]]);
        const withModel = await estimateOf(24, 24, 100, 2, makeEstimator(medians, [LlmRunner.CAPABILITY, EmbeddingModel.CAPABILITY]));
        const withoutModel = await estimateOf(24, 24, 100, 2, makeEstimator(medians));

        expect(withModel.getExpectedMs(StepKey.EmbeddingIndex)).toBe(4_000);
        expect(withoutModel.getExpectedMs(StepKey.EmbeddingIndex)).toBe(0);
    });
});
