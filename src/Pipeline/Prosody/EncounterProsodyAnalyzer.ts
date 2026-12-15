import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { Statistics } from '@/Math';
import { VoiceLabel } from '../Diarize/Value/VoiceLabel';
import { PitchTurnSelector } from './PitchTurnSelector';
import { ProsodyMeasureAggregator } from './ProsodyMeasureAggregator';
import { ProsodyTrackBuilder } from './ProsodyTrackBuilder';
import { ProsodyTurnSelector } from './ProsodyTurnSelector';
import { RejectedMeasureFinder } from './RejectedMeasureFinder';
import { SpeechActMerger } from './SpeechActMerger';
import { SpeechActPhraseLinker } from './SpeechActPhraseLinker';
import { TurnPauseFinder } from './TurnPauseFinder';
import { EncounterProsodyReading } from './Value/EncounterProsodyReading';
import type { PauseSpan } from './Value/PauseSpan';
import { ProsodyMeasureInput } from './Value/ProsodyMeasureInput';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import { ProsodyTurn } from './Value/ProsodyTurn';
import type { SpeechAct } from './Value/SpeechAct';

/**
 * EncounterProsodyAnalyzer - the reading of ONE encounter: it keeps the
 * reliably attributed turns, merges their consecutive speech acts, links the
 * vad phrases to the acts, then hands the retained turns to the adaptive pitch
 * selector, the measure aggregator, the quality control and the curve builder.
 * No NaN crosses out: every missing sample leaves its measure out.
 */
export class EncounterProsodyAnalyzer {
    public constructor(
        private readonly pauseFinder: TurnPauseFinder,
        private readonly turnSelector: ProsodyTurnSelector,
        private readonly actMerger: SpeechActMerger,
        private readonly phraseLinker: SpeechActPhraseLinker,
        private readonly pitchSelector: PitchTurnSelector,
        private readonly policy: ProsodyMeasurePolicy,
        private readonly aggregator: ProsodyMeasureAggregator,
        private readonly rejectedFinder: RejectedMeasureFinder,
        private readonly trackBuilder: ProsodyTrackBuilder,
    ) {}

    public analyze(
        encounter: Encounter,
        rows: readonly TurnProsodyMetrics[],
        turns: readonly SpeechTurn[],
        phrases: readonly SpokenPhrase[],
    ): EncounterProsodyReading {
        const orderedTurns = this.getOrderedTurnsOf(turns);
        const selection = this.turnSelector.select(orderedTurns);
        const acts = this.phraseLinker.link(this.actMerger.merge(orderedTurns, selection), phrases);
        const patientTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.PATIENT);
        const therapistTurns = selection.retainedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.THERAPIST);
        const prosodyTurns = this.getProsodyTurnsOf(patientTurns, rows);
        const therapistProsodyTurns = this.getProsodyTurnsOf(therapistTurns, rows);
        const pitchSelection = this.pitchSelector.select(prosodyTurns);
        const pauses = this.getPatientPausesOf(acts);
        const spokenMs = this.getSpokenMsOf(patientTurns);
        const durationMs = this.getDurationOf(encounter, orderedTurns);
        const tracks = this.trackBuilder.build(durationMs, prosodyTurns, pitchSelection.retainedTurns);
        const aggregate = this.aggregator.aggregate(
            new ProsodyMeasureInput(
                prosodyTurns,
                therapistProsodyTurns,
                pitchSelection,
                selection.retainedTurns,
                acts,
                pauses,
                spokenMs,
            ),
        );

        return new EncounterProsodyReading(
            aggregate.values,
            this.rejectedFinder.find(prosodyTurns, pauses, pitchSelection.rejected),
            spokenMs,
            patientTurns.length,
            prosodyTurns.filter((turn) => turn.row.getNbFrames() > 0 && turn.row.getVoicedRatio() > 0).length,
            selection.nbExcludedTurns,
            aggregate.responseDelay,
            this.hasSufficientVoicedCoverage(patientTurns, prosodyTurns),
            rows[0]?.getDspVersion() ?? '',
            rows[0]?.getModelVersion() ?? '',
            tracks.pitch,
            tracks.pace,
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
    EncounterProsodyAnalyzer,
    () =>
        new EncounterProsodyAnalyzer(
            Container.get(TurnPauseFinder),
            Container.get(ProsodyTurnSelector),
            Container.get(SpeechActMerger),
            Container.get(SpeechActPhraseLinker),
            Container.get(PitchTurnSelector),
            Container.get(ProsodyMeasurePolicy),
            Container.get(ProsodyMeasureAggregator),
            Container.get(RejectedMeasureFinder),
            Container.get(ProsodyTrackBuilder),
        ),
);
