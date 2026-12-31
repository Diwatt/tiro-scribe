import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import { EmbeddingModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import { VadStep } from '../Step/VadStep';
import type { EncounterDurationBasis } from './Value/EncounterDurationBasis';
import { EncounterDurationEstimate } from './Value/EncounterDurationEstimate';

/**
 * StepDurationEstimator - forecasts every step's duration: built-in rates from the
 * Pixel 10a run, or the device's measured job median; an uninstalled model weighs 0.
 */
export class StepDurationEstimator {
    /** Built-in rates from the Pixel 10a run: seconds per audio minute. */
    public static readonly VAD_MS_PER_AUDIO_MS = 1_700 / 60_000;
    public static readonly ASR_MS_PER_AUDIO_MS = 15_000 / 60_000;
    public static readonly SPEAKER_MS_PER_AUDIO_MS = 3_600 / 60_000;
    public static readonly PROSODY_MS_PER_TURN = 700;
    public static readonly PROSODY_ACOUSTIC_QUALITY_MS = 20_000;
    public static readonly SUMMARY_MS_PER_BLOCK = 230_000;
    public static readonly SUMMARY_MERGE_MS = 100_000;
    public static readonly ESTIMATED_TURNS_PER_MINUTE = 14;
    public static readonly ESTIMATED_MINUTES_PER_BLOCK = 7;

    public constructor(
        private readonly calibrationRepository: StepDurationCalibrationRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
    ) {}

    public async estimate(facts: EncounterDurationBasis): Promise<EncounterDurationEstimate> {
        const medians = await this.calibrationRepository.getMedians();
        const hasSummaryModel = (await this.modelConfigResolver.findInstalled(LlmRunner.CAPABILITY)) !== null;
        const hasEmbeddingModel = (await this.modelConfigResolver.findInstalled(EmbeddingModel.CAPABILITY)) !== null;
        const audioMs = Math.max(0, facts.totalDurationMs);
        const audioMinutes = audioMs / 60_000;
        const turns =
            facts.nbSpeechTurns ??
            Math.max(1, Math.round(audioMinutes * StepDurationEstimator.ESTIMATED_TURNS_PER_MINUTE));
        const blocks =
            facts.nbSummaryBlocks ??
            Math.max(1, Math.ceil(audioMinutes / StepDurationEstimator.ESTIMATED_MINUTES_PER_BLOCK));
        const expectedMsByStep = new Map<StepKey, number>();
        for (const step of Object.values(StepKey)) {
            expectedMsByStep.set(
                step,
                StepDurationEstimator.getExpectedMs(
                    step,
                    facts,
                    medians,
                    audioMs,
                    turns,
                    blocks,
                    hasSummaryModel,
                    hasEmbeddingModel,
                ),
            );
        }

        return new EncounterDurationEstimate(expectedMsByStep);
    }

    private static getAsrExpectedMs(median: number | undefined, audioMs: number, nbPlannedSegments: number): number {
        if (median !== undefined) {
            return median * Math.max(1, nbPlannedSegments);
        }

        return audioMs * StepDurationEstimator.ASR_MS_PER_AUDIO_MS;
    }

    private static getEmbeddingExpectedMs(median: number | undefined, hasEmbeddingModel: boolean): number {
        return hasEmbeddingModel && median !== undefined ? median : 0;
    }

    private static getExpectedMs(
        step: StepKey,
        facts: EncounterDurationBasis,
        medians: ReadonlyMap<StepKey, number>,
        audioMs: number,
        turns: number,
        blocks: number,
        hasSummaryModel: boolean,
        hasEmbeddingModel: boolean,
    ): number {
        const median = medians.get(step);
        switch (step) {
            case StepKey.Vad:
                return StepDurationEstimator.getVadExpectedMs(median, audioMs);
            case StepKey.Asr:
                return StepDurationEstimator.getAsrExpectedMs(median, audioMs, facts.nbPlannedSegments);
            case StepKey.SpeakerAttribution:
                return median ?? audioMs * StepDurationEstimator.SPEAKER_MS_PER_AUDIO_MS;
            case StepKey.Prosody:
                return StepDurationEstimator.getProsodyExpectedMs(median, turns);
            case StepKey.EncounterSummary:
                return StepDurationEstimator.getSummaryExpectedMs(median, blocks, hasSummaryModel);
            case StepKey.EmbeddingIndex:
                return StepDurationEstimator.getEmbeddingExpectedMs(median, hasEmbeddingModel);
            case StepKey.AsrSegmentPlanning:
                return median ?? 0;
            case StepKey.Record:
            case StepKey.Diarize:
            case StepKey.Speakers:
                return 0;
            default: {
                const uncoveredStep: never = step;

                throw new PipelineException(`No duration forecast for step ${String(uncoveredStep)}`);
            }
        }
    }

    private static getProsodyExpectedMs(median: number | undefined, turns: number): number {
        return (
            (median ?? StepDurationEstimator.PROSODY_MS_PER_TURN) * turns +
            StepDurationEstimator.PROSODY_ACOUSTIC_QUALITY_MS
        );
    }

    private static getSummaryExpectedMs(median: number | undefined, blocks: number, hasSummaryModel: boolean): number {
        if (!hasSummaryModel) {
            return 0;
        }
        const mergeMs = blocks > 1 ? StepDurationEstimator.SUMMARY_MERGE_MS : 0;

        return (median ?? StepDurationEstimator.SUMMARY_MS_PER_BLOCK) * blocks + mergeMs;
    }

    private static getVadExpectedMs(median: number | undefined, audioMs: number): number {
        if (median === undefined) {
            return audioMs * StepDurationEstimator.VAD_MS_PER_AUDIO_MS;
        }
        const nbJobs = Math.max(1, Math.ceil(audioMs / VadStep.JOB_SLICE_MS));

        return median * nbJobs;
    }
}

Container.register(
    StepDurationEstimator,
    () =>
        new StepDurationEstimator(Container.get(StepDurationCalibrationRepository), Container.get(ModelConfigResolver)),
);
