import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { Statistics } from '@/Math';
import { VoiceLabel } from '../../Diarize/Value/VoiceLabel';
import type { MergedTurn } from '../MergedTurn/Value/MergedTurn';
import type { PauseInterval } from '../MergedTurn/Value/PauseInterval';
import type { ArticulationSample } from '../Reading/Value/ArticulationSample';
import type { ProsodyTurn } from '../Reading/Value/ProsodyTurn';
import { PitchHistogram } from '../SpeechTurn/Value/PitchHistogram';
import { SpeechRateSummary } from '../SpeechTurn/Value/SpeechRateSummary';
import { ProsodyAggregate } from './Value/ProsodyAggregate';
import type { ProsodyMeasureInput } from './Value/ProsodyMeasureInput';
import { ProsodyMeasureKind } from './Value/ProsodyMeasureKind';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import type { ResponseDelaySummary } from './Value/ResponseDelaySummary';

/**
 * ProsodyMeasureAggregator - every measurable prosody measure of one encounter:
 * melody and dynamics over reliable turns, articulation and pauses over the
 * voice activity trace, exchange measures over merged turns and the level gap
 * against the therapist. A measure with no valid sample is absent, never a zero.
 */
export class ProsodyMeasureAggregator {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public aggregate(input: ProsodyMeasureInput): ProsodyAggregate {
        const values = new Map<ProsodyMeasureKind, number>();
        this.fillPitchValues(values, input.sampleSelection.pitchSelection.retainedTurns);
        this.fillPitchRangeValue(values, input.sampleSelection.pitchSelection.retainedTurns);
        this.fillHighFrequencyEnergyRatioValue(values, input.speakerTurnMatch.patientTurns);
        this.fillVoicePeriodicityValue(values, input.speakerTurnMatch.patientTurns);
        this.fillIntensityValue(values, input.speakerTurnMatch.patientTurns);
        this.fillRelativeIntensityValue(values, input.speakerTurnMatch.patientTurns, input.speakerTurnMatch.therapistTurns);
        this.fillArticulationRateValue(values, input.sampleSelection.articulationSelection.samples);
        const longPauses = this.fillPauseMetricsValues(values, input);
        this.fillResponseDelayValue(values, input.responseDelay);
        this.fillTalkTimeValue(values, input.attributedTurns);
        this.fillTurnLengthValue(values, input.mergedTurns);

        return new ProsodyAggregate(values, input.responseDelay, longPauses);
    }

    private fillArticulationRateValue(
        values: Map<ProsodyMeasureKind, number>,
        samples: readonly ArticulationSample[],
    ): void {
        if (samples.length === 0) {
            return;
        }
        const totalSyllables = Statistics.getSum(samples.map((sample) => sample.nbSyllables));
        const totalPhonationMs = Statistics.getSum(samples.map((sample) => sample.phonationMs));
        if (totalPhonationMs <= 0) {
            return;
        }
        values.set(ProsodyMeasureKind.ArticulationRate, totalSyllables / (totalPhonationMs / 1000));
    }

    private fillIntensityValue(values: Map<ProsodyMeasureKind, number>, prosodyTurns: readonly ProsodyTurn[]): void {
        const measuredTurns = prosodyTurns.filter((turn) => turn.isMeasured());
        if (measuredTurns.length === 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.IntensityVariability,
            Statistics.getWeightedAverage(
                measuredTurns.map((turn) => turn.row.getIntensityDispersionDb()),
                measuredTurns.map((turn) => turn.getVoicedFrameWeight()),
            ),
        );
    }

    // Session high-frequency energy ratio: voiced-frame-weighted average of the per-turn values.
    private fillHighFrequencyEnergyRatioValue(values: Map<ProsodyMeasureKind, number>, prosodyTurns: readonly ProsodyTurn[]): void {
        const measuredTurns = prosodyTurns.filter((turn) => turn.isVoiced() && turn.row.getHighFrequencyEnergyRatioDb() !== null);
        if (measuredTurns.length === 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.HighFrequencyEnergyRatio,
            Statistics.getWeightedAverage(
                measuredTurns.map((turn) => turn.row.getHighFrequencyEnergyRatioDb() as number),
                measuredTurns.map((turn) => turn.getVoicedFrameWeight()),
            ),
        );
    }

    // Session voice periodicity: voiced-frame-weighted median of the per-turn values.
    private fillVoicePeriodicityValue(values: Map<ProsodyMeasureKind, number>, prosodyTurns: readonly ProsodyTurn[]): void {
        const measuredTurns = prosodyTurns.filter((turn) => turn.isVoiced() && turn.row.getVoicePeriodicityDb() !== null);
        if (measuredTurns.length === 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.VoicePeriodicity,
            ProsodyMeasureAggregator.getMedianWeightedByVoicedFrames(
                measuredTurns.map((turn) => turn.row.getVoicePeriodicityDb() as number),
                measuredTurns.map((turn) => turn.getVoicedFrameWeight()),
            ),
        );
    }

    // Middle value once ranked, each turn counting for its voiced frames: a long turn outweighs a short one.
    private static getMedianWeightedByVoicedFrames(values: readonly number[], weights: readonly number[]): number {
        const pairs = values.map((value, index) => ({ value, weight: weights[index] ?? 0 })).sort((a, b) => a.value - b.value);
        const totalWeight = pairs.reduce((sum, pair) => sum + pair.weight, 0);
        if (totalWeight <= 0) {
            return Statistics.getMedian(values);
        }
        let cumulative = 0;
        for (const pair of pairs) {
            cumulative += pair.weight;
            if (cumulative >= totalWeight / 2) {
                return pair.value;
            }
        }

        return pairs[pairs.length - 1]?.value ?? 0;
    }

    private fillLongPausesValue(
        values: Map<ProsodyMeasureKind, number>,
        input: ProsodyMeasureInput,
        phonationMs: number,
    ): readonly PauseInterval[] {
        if (input.pauseReading.spokenMs <= 0 || phonationMs <= 0) {
            return [];
        }
        const longPauses = input.pauseReading.pauses.filter((pause) => this.policy.isLongPause(pause.getDurationMs()));
        const spokenMinutes = input.pauseReading.spokenMs / SpeechRateSummary.MILLISECONDS_PER_MINUTE;
        values.set(ProsodyMeasureKind.LongPauses, longPauses.length / spokenMinutes);

        return longPauses;
    }

    private fillPauseMetricsValues(values: Map<ProsodyMeasureKind, number>, input: ProsodyMeasureInput): readonly PauseInterval[] {
        const trace = input.voiceActivityTrace;
        if (trace.intervals.length === 0) {
            return [];
        }
        const patientMergedTurns = input.mergedTurns.filter((mergedTurn) => mergedTurn.isRetainedPatient());
        const phonationMs = Statistics.getSum(
            patientMergedTurns.map((mergedTurn) => trace.getVoicedMsIn(mergedTurn.startTime, mergedTurn.endTime)),
        );
        const realPauses = input.pauseReading.pauses.filter((pause) => this.policy.isRealPause(pause.getDurationMs()));
        const pauseTotalMs = Statistics.getSum(realPauses.map((pause) => pause.getDurationMs()));
        if (realPauses.length > 0) {
            values.set(
                ProsodyMeasureKind.MedianPauseDuration,
                Statistics.getMedian(realPauses.map((pause) => pause.getDurationMs())) / 1000,
            );
        }
        const totalMs = phonationMs + pauseTotalMs;
        if (totalMs > 0) {
            values.set(ProsodyMeasureKind.PauseRatio, (pauseTotalMs / totalMs) * 100);
        }

        return this.fillLongPausesValue(values, input, phonationMs);
    }

    private fillPitchRangeValue(
        values: Map<ProsodyMeasureKind, number>,
        pitchTurns: readonly ProsodyTurn[],
    ): void {
        const histogram = PitchHistogram.mergeHistograms(
            pitchTurns.map((turn) => turn.row.getPitchHistogram()),
        );
        const rangeSemitones = histogram?.getRangeSemitones() ?? null;
        if (rangeSemitones === null) {
            return;
        }
        values.set(ProsodyMeasureKind.PitchRangeSemitones, rangeSemitones);
    }

    private fillPitchValues(values: Map<ProsodyMeasureKind, number>, pitchTurns: readonly ProsodyTurn[]): void {
        if (pitchTurns.length === 0) {
            return;
        }
        // Median pitch reads the merged voiced histogram, so a long monologue outweighs a two-frame turn;
        // legacy rows without a histogram fall back to the median of the per-turn medians.
        const medianPitchHz =
            PitchHistogram.mergeHistograms(pitchTurns.map((turn) => turn.row.getPitchHistogram()))?.getMedianHz() ??
            Statistics.getMedian(pitchTurns.map((turn) => turn.row.getMedianPitchHz()));
        values.set(ProsodyMeasureKind.MedianPitch, medianPitchHz);
        const weights = pitchTurns.map((turn) => turn.getVoicedFrameWeight());
        if (Statistics.getSum(weights) <= 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.PitchVariability,
            Statistics.getWeightedAverage(
                pitchTurns.map((turn) => turn.row.getPitchDispersionSemitones()),
                weights,
            ),
        );
    }

    private fillRelativeIntensityValue(
        values: Map<ProsodyMeasureKind, number>,
        patientTurns: readonly ProsodyTurn[],
        therapistTurns: readonly ProsodyTurn[],
    ): void {
        const patientLevel = this.getVoicedIntensityLevel(patientTurns);
        const therapistLevel = this.getVoicedIntensityLevel(therapistTurns);
        if (patientLevel === null || therapistLevel === null) {
            return;
        }
        values.set(ProsodyMeasureKind.RelativeIntensity, patientLevel - therapistLevel);
    }

    private fillResponseDelayValue(
        values: Map<ProsodyMeasureKind, number>,
        responseDelay: ResponseDelaySummary | null,
    ): void {
        if (responseDelay === null) {
            return;
        }
        values.set(ProsodyMeasureKind.ResponseDelay, responseDelay.medianMs / 1000);
    }

    private fillTalkTimeValue(values: Map<ProsodyMeasureKind, number>, attributedTurns: readonly SpeechTurn[]): void {
        let totalMs = 0;
        let patientMs = 0;
        for (const turn of attributedTurns) {
            const durationMs = Math.max(0, turn.endTime - turn.startTime);
            totalMs += durationMs;
            if (turn.speakerLabel === VoiceLabel.PATIENT) {
                patientMs += durationMs;
            }
        }
        if (totalMs === 0) {
            return;
        }
        values.set(ProsodyMeasureKind.TalkTime, (patientMs / totalMs) * 100);
    }

    private fillTurnLengthValue(values: Map<ProsodyMeasureKind, number>, mergedTurns: readonly MergedTurn[]): void {
        const patientMergedTurns = mergedTurns.filter((mergedTurn) => mergedTurn.isRetainedPatient());
        if (patientMergedTurns.length === 0) {
            return;
        }
        const spokenMs = Statistics.getSum(patientMergedTurns.map((mergedTurn) => mergedTurn.getDurationMs()));
        values.set(ProsodyMeasureKind.TurnLength, spokenMs / patientMergedTurns.length / 1000);
    }


    private getVoicedIntensityLevel(prosodyTurns: readonly ProsodyTurn[]): number | null {
        const intensityTurns = prosodyTurns.filter((turn) => turn.isVoiced() || turn.isIntensityOnly());
        if (intensityTurns.length === 0) {
            return null;
        }
        const weights = intensityTurns.map((turn) => turn.getIntensityWeight());
        if (Statistics.getSum(weights) <= 0) {
            return null;
        }

        return Statistics.getWeightedAverage(
            intensityTurns.map((turn) => turn.row.getAverageIntensityDbfs()),
            weights,
        );
    }
}

Container.register(ProsodyMeasureAggregator, () => new ProsodyMeasureAggregator(Container.get(ProsodyMeasurePolicy)));
