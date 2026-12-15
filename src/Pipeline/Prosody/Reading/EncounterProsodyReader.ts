import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { Statistics } from '@/Math';
import { VoiceLabel } from '../../Diarize/Value/VoiceLabel';
import { SpeechActMerger } from '../Acts/SpeechActMerger';
import { SpeechActPhraseLinker } from '../Acts/SpeechActPhraseLinker';
import { TurnPauseFinder } from '../Acts/TurnPauseFinder';
import type { PauseSpan } from '../Acts/Value/PauseSpan';
import type { SpeechAct } from '../Acts/Value/SpeechAct';
import { ProsodyMeasureAggregator } from '../Measure/ProsodyMeasureAggregator';
import { ProsodyTrackBuilder } from '../Measure/ProsodyTrackBuilder';
import { RejectedMeasureFinder } from '../Measure/RejectedMeasureFinder';
import { ProsodyMeasureInput } from '../Measure/Value/ProsodyMeasureInput';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { ArticulationRateAnalyzer } from './ArticulationRateAnalyzer';
import { PitchTurnSelector } from './PitchTurnSelector';
import { ProsodyTurnSelector } from './ProsodyTurnSelector';
import { EncounterProsodyFacts } from './Value/EncounterProsodyFacts';
import { ProsodyTurn } from './Value/ProsodyTurn';

/**
 * EncounterProsodyReader - the reading of ONE encounter: keeps attributed
 * turns, merges consecutive speech acts, links vad phrases, then hands the
 * retained turns to pitch selection, articulation, aggregation, quality control
 * and curves. Every missing sample leaves its measure out, never a NaN.
 */
export class EncounterProsodyReader {
    public constructor(
        private readonly pauseFinder: TurnPauseFinder,
        private readonly turnSelector: ProsodyTurnSelector,
        private readonly actMerger: SpeechActMerger,
        private readonly phraseLinker: SpeechActPhraseLinker,
        private readonly pitchSelector: PitchTurnSelector,
        private readonly articulationAnalyzer: ArticulationRateAnalyzer,
        private readonly policy: ProsodyMeasurePolicy,
        private readonly aggregator: ProsodyMeasureAggregator,
        private readonly rejectedFinder: RejectedMeasureFinder,
        private readonly trackBuilder: ProsodyTrackBuilder,
    ) {}

    public read(
        encounter: Encounter,
        rows: readonly TurnProsodyMetrics[],
        turns: readonly SpeechTurn[],
        phrases: readonly SpokenPhrase[],
    ): EncounterProsodyFacts {
        const orderedTurns = this.getOrderedTurnsOf(turns);
        const selection = this.turnSelector.select(orderedTurns);
        const acts = this.phraseLinker.link(this.actMerger.merge(orderedTurns, selection), phrases);
        const patientTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.PATIENT);
        const therapistTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.THERAPIST);
        const prosodyTurns = this.getProsodyTurnsOf(patientTurns, rows);
        const therapistProsodyTurns = this.getProsodyTurnsOf(therapistTurns, rows);
        const pitchSelection = this.pitchSelector.select(prosodyTurns);
        const articulationSelection = this.articulationAnalyzer.analyze(acts, rows);
        const pauses = this.getPatientPausesOf(acts);
        const spokenMs = this.getSpokenMsOf(patientTurns);
        const durationMs = this.getDurationOf(encounter, orderedTurns);
        const tracks = this.trackBuilder.build(
            durationMs,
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
                acts,
                pauses,
                spokenMs,
                articulationSelection,
            ),
        );

        return new EncounterProsodyFacts(
            aggregate.values,
            this.rejectedFinder.find(pauses, pitchSelection.rejected, articulationSelection.rejected),
            spokenMs,
            patientTurns.length,
            prosodyTurns.filter((turn) => turn.row.getNbFrames() > 0 && turn.row.getVoicedRatio() > 0).length,
            selection.nbExcludedTurns,
            aggregate.responseDelay,
            this.hasSufficientVoicedCoverage(patientTurns, prosodyTurns),
            rows[0]?.getDspVersion() ?? '',
            rows[0]?.getModelVersion() ?? '',
            tracks.pitch,
            tracks.articulation,
            tracks.intensity,
            durationMs,
        );
    }

    private getDurationOf(encounter: Encounter, turns: readonly SpeechTurn[]): number {
        let maxEndMs = 0;
        for (const turn of turns) {
            maxEndMs = Math.max(maxEndMs, turn.endTime);
        }

        return Math.max(encounter.getTotalDuration(), maxEndMs);
    }

    private getOrderedTurnsOf(turns: readonly SpeechTurn[]): SpeechTurn[] {
        return [...turns].sort(
            (first, second) => first.startTime - second.startTime || first.endTime - second.endTime,
        );
    }

    private getPatientPausesOf(acts: readonly SpeechAct[]): PauseSpan[] {
        const pauses: PauseSpan[] = [];
        for (const act of acts) {
            if (!act.isRetained || act.speakerLabel !== VoiceLabel.PATIENT) {
                continue;
            }
            pauses.push(...this.pauseFinder.getPausesOf(act));
        }

        return pauses;
    }

    private getProsodyTurnsOf(turns: readonly SpeechTurn[], rows: readonly TurnProsodyMetrics[]): ProsodyTurn[] {
        const rowsByTurnId = new Map(rows.map((row) => [row.getTurnId(), row] as const));
        const prosodyTurns: ProsodyTurn[] = [];
        for (const turn of turns) {
            const row = rowsByTurnId.get(turn.id);
            if (row != null) {
                prosodyTurns.push(new ProsodyTurn(turn, row));
            }
        }

        return prosodyTurns;
    }

    private getSpokenMsOf(turns: readonly SpeechTurn[]): number {
        return Statistics.getSumOf(turns.map((turn) => Math.max(0, turn.endTime - turn.startTime)));
    }

    private hasSufficientVoicedCoverage(
        patientTurns: readonly SpeechTurn[],
        prosodyTurns: readonly ProsodyTurn[],
    ): boolean {
        if (patientTurns.length === 0) {
            return false;
        }
        const measuredTurns = prosodyTurns.filter((turn) => turn.row.getNbFrames() > 0);
        if (measuredTurns.length / patientTurns.length < this.policy.minMeasuredTurnRatio) {
            return false;
        }
        const voicedRatio = Statistics.getAverageOf(measuredTurns.map((turn) => turn.row.getVoicedRatio()));

        return voicedRatio >= this.policy.minVoicedRatio;
    }
}

Container.register(
    EncounterProsodyReader,
    () =>
        new EncounterProsodyReader(
            Container.get(TurnPauseFinder),
            Container.get(ProsodyTurnSelector),
            Container.get(SpeechActMerger),
            Container.get(SpeechActPhraseLinker),
            Container.get(PitchTurnSelector),
            Container.get(ArticulationRateAnalyzer),
            Container.get(ProsodyMeasurePolicy),
            Container.get(ProsodyMeasureAggregator),
            Container.get(RejectedMeasureFinder),
            Container.get(ProsodyTrackBuilder),
        ),
);
