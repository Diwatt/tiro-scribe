import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import { VadStep } from '../../Step/VadStep';
import type { EncounterDurationBasis } from './EncounterDurationBasis';

/**
 * EncounterDurationForecast - the duration forecast of one encounter: the
 * measured job medians, the audio length, the turn and block counts and the
 * installed models its rates weigh. An uninstalled model weighs zero.
 */
export class EncounterDurationForecast {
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
        public readonly audioMs: number,
        public readonly nbPlannedSegments: number,
        public readonly nbSpeechTurns: number,
        public readonly nbSummaryBlocks: number,
        public readonly medians: ReadonlyMap<StepKey, number>,
        public readonly hasSummaryModel: boolean,
        public readonly hasEmbeddingModel: boolean,
    ) {}

    /** The forecast of one encounter: the counts the transcription already
     * carries, or the ones its audio length suggests. */
    public static fromBasis(
        basis: EncounterDurationBasis,
        medians: ReadonlyMap<StepKey, number>,
        hasSummaryModel: boolean,
        hasEmbeddingModel: boolean,
    ): EncounterDurationForecast {
        const audioMs = Math.max(0, basis.totalDurationMs);
        const audioMinutes = audioMs / 60_000;
        const nbSpeechTurns =
            basis.nbSpeechTurns ??
            Math.max(1, Math.round(audioMinutes * EncounterDurationForecast.ESTIMATED_TURNS_PER_MINUTE));
        const nbSummaryBlocks =
            basis.nbSummaryBlocks ??
            Math.max(1, Math.ceil(audioMinutes / EncounterDurationForecast.ESTIMATED_MINUTES_PER_BLOCK));

        return new EncounterDurationForecast(
            audioMs,
            basis.nbPlannedSegments,
            nbSpeechTurns,
            nbSummaryBlocks,
            medians,
            hasSummaryModel,
            hasEmbeddingModel,
        );
    }

    public getExpectedMs(step: StepKey): number {
        const median = this.medians.get(step);
        switch (step) {
            case StepKey.Vad:
                return this.getVadExpectedMs(median);
            case StepKey.Asr:
                return this.getAsrExpectedMs(median);
            case StepKey.SpeakerAttribution:
                return median ?? this.audioMs * EncounterDurationForecast.SPEAKER_MS_PER_AUDIO_MS;
            case StepKey.Prosody:
                return this.getProsodyExpectedMs(median);
            case StepKey.EncounterSummary:
                return this.getSummaryExpectedMs(median);
            case StepKey.EmbeddingIndex:
                return this.getEmbeddingExpectedMs(median);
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

    private getAsrExpectedMs(median: number | undefined): number {
        if (median !== undefined) {
            return median * Math.max(1, this.nbPlannedSegments);
        }

        return this.audioMs * EncounterDurationForecast.ASR_MS_PER_AUDIO_MS;
    }

    private getEmbeddingExpectedMs(median: number | undefined): number {
        return this.hasEmbeddingModel && median !== undefined ? median : 0;
    }

    private getProsodyExpectedMs(median: number | undefined): number {
        return (
            (median ?? EncounterDurationForecast.PROSODY_MS_PER_TURN) * this.nbSpeechTurns +
            EncounterDurationForecast.PROSODY_ACOUSTIC_QUALITY_MS
        );
    }

    private getSummaryExpectedMs(median: number | undefined): number {
        if (!this.hasSummaryModel) {
            return 0;
        }
        const mergeMs = this.nbSummaryBlocks > 1 ? EncounterDurationForecast.SUMMARY_MERGE_MS : 0;

        return (median ?? EncounterDurationForecast.SUMMARY_MS_PER_BLOCK) * this.nbSummaryBlocks + mergeMs;
    }

    private getVadExpectedMs(median: number | undefined): number {
        if (median === undefined) {
            return this.audioMs * EncounterDurationForecast.VAD_MS_PER_AUDIO_MS;
        }
        const nbJobs = Math.max(1, Math.ceil(this.audioMs / VadStep.JOB_SLICE_MS));

        return median * nbJobs;
    }
}
