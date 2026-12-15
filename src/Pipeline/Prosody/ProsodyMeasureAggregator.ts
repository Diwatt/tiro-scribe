import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { Statistics } from '@/Math';
import { VoiceLabel } from '../Diarize/Value/VoiceLabel';
import { ProsodyAggregate } from './Value/ProsodyAggregate';
import type { ProsodyMeasureInput } from './Value/ProsodyMeasureInput';
import { ProsodyMeasureKind } from './Value/ProsodyMeasureKind';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import type { ProsodyTurn } from './Value/ProsodyTurn';
import { ResponseDelaySummary } from './Value/ResponseDelaySummary';
import type { SpeechAct } from './Value/SpeechAct';
import { SpeechRateSummary } from './Value/SpeechRateSummary';

/**
 * ProsodyMeasureAggregator - the value of every measurable prosody measure of
 * one encounter: the melody and dynamics over the reliable subject turns, the
 * pauses over the vad phrases linked to the patient speech acts, the exchange
 * measures over the merged acts and the voice level gap against the therapist.
 * A measure with no valid sample is absent from the map, never a zero.
 */
export class ProsodyMeasureAggregator {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public aggregate(input: ProsodyMeasureInput): ProsodyAggregate {
        const values = new Map<ProsodyMeasureKind, number>();
        this.fillPitchValues(values, input.pitchSelection.retainedTurns);
        this.fillIntensityValue(values, input.patientTurns);
        this.fillRelativeIntensityValue(values, input.patientTurns, input.therapistTurns);
        this.fillPaceValue(values, input.patientTurns);
        this.fillLongPausesValue(values, input);
        const responseDelay = this.getResponseDelaySummaryOf(input.acts);
        this.fillResponseDelayValue(values, responseDelay);
        this.fillTalkTimeValue(values, input.attributedTurns);
        this.fillTurnLengthValue(values, input.acts);

        return new ProsodyAggregate(values, responseDelay);
    }

    private fillIntensityValue(values: Map<ProsodyMeasureKind, number>, prosodyTurns: readonly ProsodyTurn[]): void {
        const measuredTurns = prosodyTurns.filter((turn) => turn.row.getNbFrames() > 0);
        if (measuredTurns.length === 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.IntensityVariability,
            Statistics.getAverageOf(measuredTurns.map((turn) => turn.row.getIntensityDispersionDb())),
        );
    }

    private fillLongPausesValue(values: Map<ProsodyMeasureKind, number>, input: ProsodyMeasureInput): void {
        const patientActs = this.getRetainedPatientActsOf(input.acts);
        if (patientActs.length === 0 || !patientActs.some((act) => act.phrases.length > 0)) {
            return;
        }
        if (input.spokenMs <= 0) {
            return;
        }
        const nbLongPauses = input.pauses.filter((pause) => this.policy.isLongPause(pause.getDurationMs())).length;
        const spokenMinutes = input.spokenMs / SpeechRateSummary.MILLISECONDS_PER_MINUTE;
        values.set(ProsodyMeasureKind.LongPauses, nbLongPauses / spokenMinutes);
    }

    private fillPaceValue(values: Map<ProsodyMeasureKind, number>, prosodyTurns: readonly ProsodyTurn[]): void {
        const validTurns = prosodyTurns.filter((turn) => {
            const wordsPerMinute = turn.row.getSpeakingRateWordsPerMinute();

            return wordsPerMinute > 0 && this.policy.isPaceInBounds(wordsPerMinute);
        });
        if (validTurns.length === 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.Pace,
            Statistics.getWeightedAverageOf(
                validTurns.map((turn) => turn.row.getSpeakingRateWordsPerMinute()),
                validTurns.map((turn) => turn.getDurationMs()),
            ),
        );
    }

    private fillPitchValues(values: Map<ProsodyMeasureKind, number>, pitchTurns: readonly ProsodyTurn[]): void {
        if (pitchTurns.length === 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.MedianPitch,
            Statistics.getMedianOf(pitchTurns.map((turn) => turn.row.getMedianPitchHz())),
        );
        const weights = pitchTurns.map((turn) => turn.row.getNbFrames() * turn.row.getVoicedRatio());
        if (Statistics.getSumOf(weights) <= 0) {
            return;
        }
        values.set(
            ProsodyMeasureKind.PitchVariability,
            Statistics.getWeightedAverageOf(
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
        const patientLevel = this.getVoicedIntensityLevelOf(patientTurns);
        const therapistLevel = this.getVoicedIntensityLevelOf(therapistTurns);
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

    private fillTurnLengthValue(values: Map<ProsodyMeasureKind, number>, acts: readonly SpeechAct[]): void {
        const patientActs = this.getRetainedPatientActsOf(acts);
        if (patientActs.length === 0) {
            return;
        }
        const spokenMs = Statistics.getSumOf(patientActs.map((act) => act.getDurationMs()));
        values.set(ProsodyMeasureKind.TurnLength, spokenMs / patientActs.length / 1000);
    }

    private getResponseDelaySummaryOf(acts: readonly SpeechAct[]): ResponseDelaySummary | null {
        const delays: number[] = [];
        for (let index = 1; index < acts.length; index++) {
            const previous = acts[index - 1] as SpeechAct;
            const current = acts[index] as SpeechAct;
            const isAnswer =
                previous.isRetained &&
                current.isRetained &&
                previous.speakerLabel === VoiceLabel.THERAPIST &&
                current.speakerLabel === VoiceLabel.PATIENT &&
                previous.phrases.length > 0 &&
                current.phrases.length > 0;
            if (!isAnswer) {
                continue;
            }
            const therapistEndMs = Math.max(...previous.phrases.map((phrase) => phrase.getEndMs()));
            const patientStartMs = Math.min(...current.phrases.map((phrase) => phrase.getStartMs()));
            if (patientStartMs >= therapistEndMs) {
                delays.push(patientStartMs - therapistEndMs);
            }
        }
        if (delays.length === 0) {
            return null;
        }

        return new ResponseDelaySummary(
            Statistics.getMedianOf(delays),
            Statistics.getPercentileOf(delays, 90),
            delays.length,
        );
    }

    private getRetainedPatientActsOf(acts: readonly SpeechAct[]): SpeechAct[] {
        return acts.filter((act) => act.isRetained && act.speakerLabel === VoiceLabel.PATIENT);
    }

    private getVoicedIntensityLevelOf(prosodyTurns: readonly ProsodyTurn[]): number | null {
        const voicedTurns = prosodyTurns.filter((turn) => turn.row.getNbFrames() > 0 && turn.row.getVoicedRatio() > 0);
        if (voicedTurns.length === 0) {
            return null;
        }
        const weights = voicedTurns.map((turn) => turn.row.getNbFrames() * turn.row.getVoicedRatio());
        if (Statistics.getSumOf(weights) <= 0) {
            return null;
        }

        return Statistics.getWeightedAverageOf(
            voicedTurns.map((turn) => turn.row.getAverageIntensityDbfs()),
            weights,
        );
    }
}

Container.register(ProsodyMeasureAggregator, () => new ProsodyMeasureAggregator(Container.get(ProsodyMeasurePolicy)));
