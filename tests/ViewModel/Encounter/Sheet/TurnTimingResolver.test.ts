import { SpeakerAttribution, SpeechTurn } from '@/Entity';
import { TurnCueKind } from '@/ViewModel/Encounter/Sheet/Value/TurnCue';
import { TurnTiming } from '@/ViewModel/Encounter/Sheet/Value/TurnTiming';
import { TurnTimingResolver } from '@/ViewModel/Encounter/Sheet/TurnTimingResolver';

const resolver = new TurnTimingResolver();

const makeTurn = (id: string, speakerLabel: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'text', 0.9, new SpeakerAttribution(speakerLabel));

const cueOf = (turns: SpeechTurn[], id: string) => resolver.resolve(turns).get(id)?.cue ?? null;

describe('TurnTimingResolver', () => {
    it('leaves the first turn without any cue', () => {
        const turns = [makeTurn('first', 'therapist', 0, 1_000)];

        expect(resolver.resolve(turns).get('first')).toBe(TurnTiming.NONE);
    });

    it('flags an overlap when the next turn starts before the previous ends', () => {
        const cue = cueOf(
            [makeTurn('therapist', 'therapist', 0, 2_000), makeTurn('patient', 'patient', 1_500, 3_000)],
            'patient',
        );

        expect(cue?.kind).toBe(TurnCueKind.Overlap);
        expect(cue?.durationMs).toBe(500);
    });

    it('leaves adjacent turns without a cue', () => {
        const cue = cueOf(
            [makeTurn('therapist', 'therapist', 0, 2_000), makeTurn('patient', 'patient', 2_000, 3_000)],
            'patient',
        );

        expect(cue).toBeNull();
    });

    it('flags the patient answer gap as a response delay', () => {
        const cue = cueOf(
            [makeTurn('therapist', 'therapist', 0, 2_000), makeTurn('patient', 'patient', 2_600, 3_500)],
            'patient',
        );

        expect(cue?.kind).toBe(TurnCueKind.ResponseDelay);
        expect(cue?.durationMs).toBe(600);
    });

    it('keeps a long answer gap as a response delay, not a silence', () => {
        const cue = cueOf(
            [makeTurn('therapist', 'therapist', 0, 2_000), makeTurn('patient', 'patient', 5_000, 6_000)],
            'patient',
        );

        expect(cue?.kind).toBe(TurnCueKind.ResponseDelay);
        expect(cue?.durationMs).toBe(3_000);
    });

    it('flags a long gap between other turns as a silence', () => {
        const cue = cueOf(
            [makeTurn('patient', 'patient', 0, 2_000), makeTurn('therapist', 'therapist', 4_500, 5_000)],
            'therapist',
        );

        expect(cue?.kind).toBe(TurnCueKind.Silence);
        expect(cue?.durationMs).toBe(2_500);
    });

    it('leaves a gap of two seconds or less between other turns without a cue', () => {
        const cue = cueOf(
            [makeTurn('patient', 'patient', 0, 2_000), makeTurn('therapist', 'therapist', 4_000, 4_500)],
            'therapist',
        );

        expect(cue).toBeNull();
    });

    it('resolves turns in reading order regardless of the stored order', () => {
        const turns = [
            makeTurn('late', 'patient', 3_000, 4_000),
            makeTurn('early', 'therapist', 0, 2_000),
        ];

        expect(cueOf(turns, 'late')?.kind).toBe(TurnCueKind.ResponseDelay);
        expect(cueOf(turns, 'early')).toBeNull();
    });
});
