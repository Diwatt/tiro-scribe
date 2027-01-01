/**
 * SpeakerTalkTimeline tests: the speaking-time facts read from the stored
 * turns - per-speaker spoken time and turn counts, merged runs on the
 * encounter time base, and the patient share that never divides by zero.
 */

import { Speaker } from '@/Entity';
import { SpeakerAttribution, SpeechTurn } from '@/Entity';
import { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';

const makeTurn = (speakerLabel: string, startMs: number, endMs: number): SpeechTurn =>
    new SpeechTurn(`turn-${startMs}`, startMs, endMs, 'words', 0.9, new SpeakerAttribution(speakerLabel));

describe('SpeakerTalkTimeline', () => {
    it('answers span layout percents on the encounter time base', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 1000, 3000)], 5000);

        expect(timeline.getLeftPercent(timeline.spans[0])).toBe(20);
        expect(timeline.getWidthPercent(timeline.spans[0])).toBe(40);
    });

    it('answers zero layout percents on an empty time base', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 1000, 3000)], 0);

        expect(timeline.getLeftPercent(timeline.spans[0])).toBe(0);
        expect(timeline.getWidthPercent(timeline.spans[0])).toBe(0);
    });

    it('sums spoken time and turn counts per speaker over a balanced dialogue', () => {
        const timeline = SpeakerTalkTimeline.of(
            [makeTurn('therapist', 0, 1500), makeTurn('patient', 1500, 3000), makeTurn('therapist', 3000, 4000)],
            5000,
        );

        expect(timeline.therapist.nbTurns).toBe(2);
        expect(timeline.therapist.spokenMs).toBe(2500);
        expect(timeline.patient.nbTurns).toBe(1);
        expect(timeline.patient.spokenMs).toBe(1500);
        expect(timeline.patientShare).toBe(0.375);
        expect(timeline.isEmpty()).toBe(false);
    });

    it('merges consecutive turns of one speaker into one run, gaps included', () => {
        const timeline = SpeakerTalkTimeline.of(
            [
                makeTurn('patient', 0, 1000),
                makeTurn('patient', 1100, 2000),
                makeTurn('therapist', 2500, 3000),
            ],
            5000,
        );

        expect(timeline.spans).toHaveLength(2);
        expect(timeline.spans[0].speaker).toBe(Speaker.Patient);
        expect(timeline.spans[0].startMs).toBe(0);
        expect(timeline.spans[0].endMs).toBe(2000);
        expect(timeline.spans[1].speaker).toBe(Speaker.Therapist);
    });

    it('builds the runs in reading order regardless of the stored order', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 1500, 3000), makeTurn('therapist', 0, 1500)], 5000);

        expect(timeline.spans).toHaveLength(2);
        expect(timeline.spans[0].speaker).toBe(Speaker.Therapist);
        expect(timeline.spans[1].speaker).toBe(Speaker.Patient);
    });

    it('reads a patient-only transcript with a full patient share', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 0, 4000)], 5000);

        expect(timeline.patient.nbTurns).toBe(1);
        expect(timeline.therapist.nbTurns).toBe(0);
        expect(timeline.therapist.spokenMs).toBe(0);
        expect(timeline.patientShare).toBe(1);
    });

    it('reads a therapist-only transcript with a zero patient share', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('therapist', 0, 4000)], 5000);

        expect(timeline.patientShare).toBe(0);
    });

    it('answers empty and shareless for a transcript without turns', () => {
        const timeline = SpeakerTalkTimeline.of([], 5000);

        expect(timeline.isEmpty()).toBe(true);
        expect(timeline.patientShare).toBeNull();
        expect(timeline.spans).toHaveLength(0);
    });

    it('never divides by zero when the turns carry no measurable time', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 1000, 1000), makeTurn('therapist', 2000, 2000)], 5000);

        expect(timeline.isEmpty()).toBe(false);
        expect(timeline.patient.nbTurns).toBe(1);
        expect(timeline.patient.spokenMs).toBe(0);
        expect(timeline.patientShare).toBeNull();
    });

    it('counts unattributed and unknown labels as patient time', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('unattributed', 0, 1000), makeTurn('spk_9d2', 1500, 3000)], 5000);

        expect(timeline.patient.nbTurns).toBe(2);
        expect(timeline.therapist.nbTurns).toBe(0);
        expect(timeline.patientShare).toBe(1);
    });

    it('clamps the runs to the encounter time base while the talk facts stay raw', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 4500, 6000)], 5000);

        expect(timeline.spans[0].endMs).toBe(5000);
        expect(timeline.patient.spokenMs).toBe(1500);
    });

    it('reads the therapist share as the complement of the patient share, rounded for display', () => {
        const timeline = SpeakerTalkTimeline.of(
            [makeTurn('therapist', 0, 1500), makeTurn('patient', 1500, 2500)],
            5000,
        );

        expect(timeline.getTherapistShare()).toBeCloseTo(0.6);
        expect(timeline.getPatientSharePercent()).toBe(40);
        expect(timeline.getTherapistSharePercent()).toBe(60);
    });

    it('has no share to read when no turn carries measurable time', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 1000, 1000)], 5000);

        expect(timeline.getTherapistShare()).toBeNull();
        expect(timeline.getPatientSharePercent()).toBeNull();
        expect(timeline.getTherapistSharePercent()).toBeNull();
    });

    it('keeps only the runs covering a non-zero width', () => {
        const timeline = SpeakerTalkTimeline.of(
            [makeTurn('patient', 1000, 1000), makeTurn('therapist', 2000, 3000)],
            5000,
        );
        const visible = timeline.getVisibleSpans();

        expect(visible).toHaveLength(1);
        expect(visible[0].speaker).toBe(Speaker.Therapist);
    });

    it('hides no run when the encounter carries no time base', () => {
        const timeline = SpeakerTalkTimeline.of([makeTurn('patient', 0, 1000), makeTurn('therapist', 2000, 3000)], 0);

        expect(timeline.spans).toHaveLength(2);
        expect(timeline.spans[0].endMs).toBe(1000);
        expect(timeline.patientShare).toBe(0.5);
    });
});
