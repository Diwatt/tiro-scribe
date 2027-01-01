/**
 * EncounterTimelineMeasurer tests: the duration covers the declared encounter
 * and the furthest turn end, while the spoken time sums the patient turns.
 */

import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { EncounterTimelineMeasurer } from '@/Pipeline';

const encounterOf = (totalDuration: number): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration });

const turnOf = (startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn('turn-1', startTime, endTime, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0));

describe('EncounterTimelineMeasurer', () => {
    const measurer = (): EncounterTimelineMeasurer => new EncounterTimelineMeasurer();

    it('keeps the declared encounter duration when every turn ends earlier', () => {
        const timeline = measurer().measure(encounterOf(10_000), [turnOf(0, 4_000)], [turnOf(0, 4_000)]);

        expect(timeline.durationMs).toBe(10_000);
        expect(timeline.spokenMs).toBe(4_000);
    });

    it('extends the duration to the furthest turn end', () => {
        const timeline = measurer().measure(
            encounterOf(5_000),
            [turnOf(0, 2_000), turnOf(2_000, 7_500)],
            [turnOf(0, 2_000)],
        );

        expect(timeline.durationMs).toBe(7_500);
        expect(timeline.spokenMs).toBe(2_000);
    });

    it('sums the patient spoken time without counting invalid negative durations', () => {
        const timeline = measurer().measure(
            encounterOf(10_000),
            [turnOf(0, 1_000), turnOf(3_000, 2_000), turnOf(4_000, 6_000)],
            [turnOf(0, 1_000), turnOf(3_000, 2_000), turnOf(4_000, 6_000)],
        );

        expect(timeline.spokenMs).toBe(3_000);
    });
});
