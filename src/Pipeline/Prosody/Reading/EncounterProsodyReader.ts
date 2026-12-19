import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { VoiceLabel } from '../../Diarize/Value/VoiceLabel';
import { ProsodyMeasureAggregator } from '../Measure/ProsodyMeasureAggregator';
import { ProsodyTrackSetBuilder } from '../Measure/ProsodyTrackSetBuilder';
import { RejectedMeasureFinder } from '../Measure/RejectedMeasureFinder';
import { ProsodyMeasureInput } from '../Measure/Value/ProsodyMeasureInput';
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
import { VoiceRegistryClassifier } from './VoiceRegistryClassifier';
import { VoiceRegistryUnitInput } from './Value/VoiceRegistryUnitInput';
import type { VoiceRegistryDistribution } from './Value/VoiceRegistryDistribution';
import type { ArticulationSample } from './Value/ArticulationSample';
import { EncounterProsodyMeasurement } from './Value/EncounterProsodyMeasurement';
import type { ProsodyTurn } from './Value/ProsodyTurn';
import { VoicedCoverageMeasurer } from './VoicedCoverageMeasurer';

/**
 * EncounterProsodyReader - the reading of ONE encounter: selects attributed
 * turns, merges consecutive same-speaker turns into merged turns, then
 * aggregates pitch, articulation, pauses and exchange measures over the
 * encounter voice activity trace. Missing samples leave measures absent, never a NaN.
 */
export class EncounterProsodyReader {
    public constructor(
        private readonly turnSelector: ProsodyTurnSelector,
        private readonly turnMerger: SpeechTurnMerger,
        private readonly turnMatcher: ProsodyTurnMatcher,
        private readonly pitchSelector: PitchTurnSelector,
        private readonly articulationAnalyzer: ArticulationRateAnalyzer,
        private readonly responseDelayAnalyzer: ResponseDelayAnalyzer,
        private readonly timelineMeasurer: EncounterTimelineMeasurer,
        private readonly coverageMeasurer: VoicedCoverageMeasurer,
        private readonly aggregator: ProsodyMeasureAggregator,
        private readonly rejectedFinder: RejectedMeasureFinder,
        private readonly trackBuilder: ProsodyTrackSetBuilder,
        private readonly voiceRegistryClassifier: VoiceRegistryClassifier,
    ) {}

    public read(
        encounter: Encounter,
        rows: readonly TurnProsodyMetrics[],
        turns: readonly SpeechTurn[],
        trace: VoiceActivityTrace,
    ): EncounterProsodyMeasurement {
        const selection = this.turnSelector.select(turns);
        const mergedTurns = this.turnMerger.merge(turns, selection);
        const patientTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.PATIENT);
        const therapistTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.THERAPIST);
        const prosodyTurns = this.turnMatcher.match(patientTurns, rows);
        const therapistProsodyTurns = this.turnMatcher.match(therapistTurns, rows);
        const pitchSelection = this.pitchSelector.select(prosodyTurns);
        const articulationSelection = this.articulationAnalyzer.analyze(mergedTurns, rows, trace);
        const responseDelay = this.responseDelayAnalyzer.analyze(mergedTurns, trace);
        const pauses = this.getPatientPausesOf(mergedTurns, trace);
        const timeline = this.timelineMeasurer.measure(encounter, turns, patientTurns);
        const coverage = this.coverageMeasurer.measure(patientTurns, prosodyTurns);
        const tracks = this.trackBuilder.build(
            timeline.durationMs,
            prosodyTurns,
            pitchSelection.retainedTurns,
            articulationSelection,
        );
        const aggregate = this.aggregator.aggregate(
            new ProsodyMeasureInput(
                prosodyTurns,
                therapistProsodyTurns,
                pitchSelection,
                selection.retainedTurns,
                mergedTurns,
                pauses,
                timeline.spokenMs,
                articulationSelection,
                trace,
                responseDelay,
            ),
        );

        const voiceRegistries = this.getVoiceRegistriesOf(
            mergedTurns,
            articulationSelection.samples,
            prosodyTurns,
            trace,
        );

        return new EncounterProsodyMeasurement(
            aggregate.values,
            this.rejectedFinder.find(pauses, pitchSelection.rejected, articulationSelection.rejected),
            timeline.spokenMs,
            patientTurns.length,
            coverage.nbVoicedPatientTurns,
            selection.nbExcludedTurns,
            aggregate.responseDelay,
            coverage.hasSufficientCoverage,
            EncounterProsodyReader.getDspVersionOf(rows),
            EncounterProsodyReader.getModelVersionOf(rows),
            tracks.pitch,
            tracks.articulation,
            tracks.intensity,
            timeline.durationMs,
            null,
            '',
            voiceRegistries,
        );
    }

    /** One registry unit per retained patient merged turn, from its articulation sample, trace pauses and rows. */
    private getVoiceRegistriesOf(
        mergedTurns: readonly MergedTurn[],
        samples: readonly ArticulationSample[],
        prosodyTurns: readonly ProsodyTurn[],
        trace: VoiceActivityTrace,
    ): VoiceRegistryDistribution | null {
        const sampleByStartTime = new Map(samples.map((sample) => [sample.startTime, sample]));
        const prosodyByTurnId = new Map(prosodyTurns.map((prosodyTurn) => [prosodyTurn.turn.id, prosodyTurn]));
        const inputs: VoiceRegistryUnitInput[] = [];
        for (const mergedTurn of mergedTurns) {
            if (!mergedTurn.isRetainedPatient()) {
                continue;
            }
            const sample = sampleByStartTime.get(mergedTurn.startTime);
            const constituents = mergedTurn.turns
                .map((turn) => prosodyByTurnId.get(turn.id))
                .filter((prosodyTurn) => prosodyTurn !== undefined);
            inputs.push(
                new VoiceRegistryUnitInput(
                    sample?.phonationMs ?? trace.getVoicedMsIn(mergedTurn.startTime, mergedTurn.endTime),
                    sample?.nbSyllables ?? null,
                    trace.getPausesIn(mergedTurn.startTime, mergedTurn.endTime).map((pause) => pause.getDurationMs()),
                    EncounterProsodyReader.getWeightedAverageOf(
                        constituents.map((prosodyTurn) => prosodyTurn.row.getPitchDispersionSemitones()),
                        constituents.map((prosodyTurn) => prosodyTurn.getVoicedFrameWeight()),
                    ),
                    EncounterProsodyReader.getWeightedAverageOf(
                        constituents.map((prosodyTurn) => prosodyTurn.row.getVoicePeriodicityDb() ?? Number.NaN),
                        constituents.map((prosodyTurn) => prosodyTurn.getVoicedFrameWeight()),
                    ),
                ),
            );
        }

        return this.voiceRegistryClassifier.classify(inputs);
    }

    private static getDspVersionOf(rows: readonly TurnProsodyMetrics[]): string {
        return rows.find((row) => row.getDspVersion() !== '')?.getDspVersion() ?? '';
    }

    private static getModelVersionOf(rows: readonly TurnProsodyMetrics[]): string {
        return rows.find((row) => row.getModelVersion() !== '')?.getModelVersion() ?? '';
    }

    private static getWeightedAverageOf(values: readonly number[], weights: readonly number[]): number | null {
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

    private getPatientPausesOf(mergedTurns: readonly MergedTurn[], trace: VoiceActivityTrace): PauseInterval[] {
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
    EncounterProsodyReader,
    () =>
        new EncounterProsodyReader(
            Container.get(ProsodyTurnSelector),
            Container.get(SpeechTurnMerger),
            Container.get(ProsodyTurnMatcher),
            Container.get(PitchTurnSelector),
            Container.get(ArticulationRateAnalyzer),
            Container.get(ResponseDelayAnalyzer),
            Container.get(EncounterTimelineMeasurer),
            Container.get(VoicedCoverageMeasurer),
            Container.get(ProsodyMeasureAggregator),
            Container.get(RejectedMeasureFinder),
            Container.get(ProsodyTrackSetBuilder),
            Container.get(VoiceRegistryClassifier),
        ),
);
