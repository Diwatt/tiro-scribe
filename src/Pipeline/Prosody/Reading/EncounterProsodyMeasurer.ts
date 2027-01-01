import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { VoiceLabel } from '../../Diarize/Value/VoiceLabel';
import { ProsodyMeasureAggregator } from '../Measure/ProsodyMeasureAggregator';
import { ProsodyTrackSetBuilder } from '../Measure/ProsodyTrackSetBuilder';
import { RejectedMeasureFinder } from '../Measure/RejectedMeasureFinder';
import { PauseReading } from '../Measure/Value/PauseReading';
import { ProsodyMeasureInput } from '../Measure/Value/ProsodyMeasureInput';
import { SampleSelection } from '../Measure/Value/SampleSelection';
import { SpeakerTurnMatch } from '../Measure/Value/SpeakerTurnMatch';
import { SpeechTurnMerger } from '../MergedTurn/SpeechTurnMerger';
import type { MergedTurn } from '../MergedTurn/Value/MergedTurn';
import type { PauseInterval } from '../MergedTurn/Value/PauseInterval';
import type { VoiceActivityTrace } from '../Quality/Value/VoiceActivityTrace';
import { ArticulationRateAnalyzer } from './ArticulationRateAnalyzer';
import { EncounterTimelineMeasurer } from './EncounterTimelineMeasurer';
import { PitchTurnSelector } from './PitchTurnSelector';
import { ProsodyTurnMatcher } from './ProsodyTurnMatcher';
import { ProsodyTurnSelector } from './ProsodyTurnSelector';
import { ResponseDelayAnalyzer } from './ResponseDelayAnalyzer';
import type { ArticulationSample } from './Value/ArticulationSample';
import { EncounterMeasure } from './Value/EncounterMeasure';
import { EncounterProsodyMeasurement } from './Value/EncounterProsodyMeasurement';
import { MeasureProvenance } from './Value/MeasureProvenance';
import { MeasureSynthesis } from './Value/MeasureSynthesis';
import type { ProsodyTurn } from './Value/ProsodyTurn';
import { TurnCoverage } from './Value/TurnCoverage';
import { TurnPreparation } from './Value/TurnPreparation';
import type { VoiceRegisterDistribution } from './Value/VoiceRegisterDistribution';
import { VoiceRegisterUnitInput } from './Value/VoiceRegisterUnitInput';
import { VoicedCoverageMeasurer } from './VoicedCoverageMeasurer';
import { VoiceRegisterClassifier } from './VoiceRegisterClassifier';

/**
 * EncounterProsodyMeasurer - the reading of ONE encounter: selects attributed
 * turns, merges consecutive same-speaker turns into merged turns, then
 * aggregates pitch, articulation, pauses and exchange measures over the
 * encounter voice activity trace. Missing samples leave measures absent, never a NaN.
 */
export class EncounterProsodyMeasurer {
    public constructor(
        private readonly preparation: TurnPreparation,
        private readonly measure: EncounterMeasure,
        private readonly synthesis: MeasureSynthesis,
    ) {}

    public read(
        encounter: Encounter,
        rows: readonly TurnProsodyRecord[],
        turns: readonly SpeechTurn[],
        trace: VoiceActivityTrace,
    ): EncounterProsodyMeasurement {
        const selection = this.preparation.turnSelector.select(turns);
        const mergedTurns = this.preparation.turnMerger.merge(turns, selection);
        const patientTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.PATIENT);
        const therapistTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.THERAPIST);
        const prosodyTurns = this.preparation.turnMatcher.match(patientTurns, rows);
        const therapistProsodyTurns = this.preparation.turnMatcher.match(therapistTurns, rows);
        const pitchSelection = this.preparation.pitchSelector.select(prosodyTurns);
        const articulationSelection = this.measure.articulationAnalyzer.analyze(mergedTurns, rows, trace);
        const responseDelay = this.measure.responseDelayAnalyzer.analyze(mergedTurns, trace);
        const pauses = this.getPatientPauses(mergedTurns, trace);
        const timeline = this.measure.timelineMeasurer.measure(encounter, turns, patientTurns);
        const coverage = this.measure.coverageMeasurer.measure(patientTurns, prosodyTurns);
        const tracks = this.synthesis.trackBuilder.build(
            timeline.durationMs,
            prosodyTurns,
            pitchSelection.retainedTurns,
            articulationSelection,
        );
        const aggregate = this.synthesis.aggregator.aggregate(
            new ProsodyMeasureInput(
                new SpeakerTurnMatch(prosodyTurns, therapistProsodyTurns),
                new SampleSelection(pitchSelection, articulationSelection),
                selection.retainedTurns,
                mergedTurns,
                new PauseReading(pauses, timeline.spokenMs),
                trace,
                responseDelay,
            ),
        );

        const voiceRegisterDistribution = this.getVoiceRegisterDistribution(
            mergedTurns,
            articulationSelection.samples,
            prosodyTurns,
            trace,
        );

        return new EncounterProsodyMeasurement(
            aggregate,
            this.synthesis.rejectedFinder.find(pauses, pitchSelection.rejected, articulationSelection.rejected),
            timeline,
            new TurnCoverage(
                patientTurns.length,
                coverage.nbVoicedPatientTurns,
                selection.nbExcludedTurns,
                coverage.hasSufficientCoverage,
            ),
            new MeasureProvenance(
                EncounterProsodyMeasurer.getDspVersion(rows),
                EncounterProsodyMeasurer.getModelVersion(rows),
                null,
                '',
            ),
            tracks,
            voiceRegisterDistribution,
        );
    }

    /** One register unit per retained patient merged turn, from its articulation sample, trace pauses and rows. */
    private getVoiceRegisterDistribution(
        mergedTurns: readonly MergedTurn[],
        samples: readonly ArticulationSample[],
        prosodyTurns: readonly ProsodyTurn[],
        trace: VoiceActivityTrace,
    ): VoiceRegisterDistribution | null {
        const sampleByStartTime = new Map(samples.map((sample) => [sample.startTime, sample]));
        const prosodyByTurnId = new Map(prosodyTurns.map((prosodyTurn) => [prosodyTurn.turn.id, prosodyTurn]));
        const inputs: VoiceRegisterUnitInput[] = [];
        for (const mergedTurn of mergedTurns) {
            if (!mergedTurn.isRetainedPatient()) {
                continue;
            }
            const sample = sampleByStartTime.get(mergedTurn.startTime);
            const constituents = mergedTurn.turns
                .map((turn) => prosodyByTurnId.get(turn.id))
                .filter((prosodyTurn) => prosodyTurn !== undefined);
            inputs.push(
                new VoiceRegisterUnitInput(
                    sample?.phonationMs ?? trace.getVoicedMsIn(mergedTurn.startTime, mergedTurn.endTime),
                    sample?.nbSyllables ?? null,
                    trace.getPausesIn(mergedTurn.startTime, mergedTurn.endTime).map((pause) => pause.getDurationMs()),
                    EncounterProsodyMeasurer.getWeightedAverage(
                        constituents.map((prosodyTurn) => prosodyTurn.row.getPitchDispersionSemitones()),
                        constituents.map((prosodyTurn) => prosodyTurn.getVoicedFrameWeight()),
                    ),
                    EncounterProsodyMeasurer.getWeightedAverage(
                        constituents.map((prosodyTurn) => prosodyTurn.row.getVoicePeriodicityDb() ?? Number.NaN),
                        constituents.map((prosodyTurn) => prosodyTurn.getVoicedFrameWeight()),
                    ),
                ),
            );
        }

        return this.synthesis.voiceRegisterClassifier.classify(inputs);
    }

    private static getDspVersion(rows: readonly TurnProsodyRecord[]): string {
        return rows.find((row) => row.getDspVersion() !== '')?.getDspVersion() ?? '';
    }

    private static getModelVersion(rows: readonly TurnProsodyRecord[]): string {
        return rows.find((row) => row.getModelVersion() !== '')?.getModelVersion() ?? '';
    }

    private static getWeightedAverage(values: readonly number[], weights: readonly number[]): number | null {
        let weightedSum = 0;
        let totalWeight = 0;
        for (let index = 0; index < values.length; index++) {
            const value = values[index] as number;
            const weight = weights[index] ?? 0;
            if (Number.isNaN(value) || weight <= 0) {
                continue;
            }
            weightedSum += value * weight;
            totalWeight += weight;
        }

        return totalWeight > 0 ? weightedSum / totalWeight : null;
    }

    private getPatientPauses(mergedTurns: readonly MergedTurn[], trace: VoiceActivityTrace): PauseInterval[] {
        const pauses: PauseInterval[] = [];
        for (const mergedTurn of mergedTurns) {
            if (!mergedTurn.isRetainedPatient()) {
                continue;
            }
            pauses.push(...trace.getPausesIn(mergedTurn.startTime, mergedTurn.endTime));
        }

        return pauses;
    }
}

Container.register(
    EncounterProsodyMeasurer,
    () =>
        new EncounterProsodyMeasurer(
            new TurnPreparation(
                Container.get(ProsodyTurnSelector),
                Container.get(SpeechTurnMerger),
                Container.get(ProsodyTurnMatcher),
                Container.get(PitchTurnSelector),
            ),
            new EncounterMeasure(
                Container.get(ArticulationRateAnalyzer),
                Container.get(ResponseDelayAnalyzer),
                Container.get(EncounterTimelineMeasurer),
                Container.get(VoicedCoverageMeasurer),
            ),
            new MeasureSynthesis(
                Container.get(ProsodyMeasureAggregator),
                Container.get(RejectedMeasureFinder),
                Container.get(ProsodyTrackSetBuilder),
                Container.get(VoiceRegisterClassifier),
            ),
        ),
);
