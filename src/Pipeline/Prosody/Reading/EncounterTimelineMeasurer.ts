import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { Statistics } from '@/Math';
import { EncounterTimeline } from './Value/EncounterTimeline';

/**
 * EncounterTimelineMeasurer - the two encounter time facts: the duration covering
 * the declared encounter and every turn, and the patient's retained spoken time.
 */
export class EncounterTimelineMeasurer {
    public measure(
        encounter: Encounter,
        turns: readonly SpeechTurn[],
        patientTurns: readonly SpeechTurn[],
    ): EncounterTimeline {
        let maxEndMs = 0;
        for (const turn of turns) {
            maxEndMs = Math.max(maxEndMs, turn.endTime);
        }
        const durationMs = Math.max(encounter.getTotalDuration(), maxEndMs);
        const spokenMs = Statistics.getSumOf(
            patientTurns.map((turn) => Math.max(0, turn.endTime - turn.startTime)),
        );

        return new EncounterTimeline(durationMs, spokenMs);
    }
}

Container.register(EncounterTimelineMeasurer, () => new EncounterTimelineMeasurer());
