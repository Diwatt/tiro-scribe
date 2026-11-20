import { Speaker } from '@/Components/Kit';
import { EncounterDetailDisplay } from '@/Screen/Display/EncounterDetailDisplay';
import { Localization } from '@/Localization';
import { Encounter, SpeechTurn } from '@/Entity';
import dayjs from 'dayjs';

const display = new EncounterDetailDisplay(new Localization());

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, speakerLabel, 0.9);

describe('EncounterDetailDisplay', () => {
    it('maps a therapist speech turn to a Speaker.Therapist line with a mm:ss time', () => {
        const lines = display.linesOf([makeSpeechTurn('therapist', 134_000, 'How has the week been?')]);

        expect(lines).toHaveLength(1);
        expect(lines[0].speaker).toBe(Speaker.Therapist);
        expect(lines[0].text).toBe('How has the week been?');
        expect(lines[0].time).toBe('02:14');
    });

    it('maps patient and unassigned speech turns to Speaker.Patient', () => {
        const lines = display.linesOf([
            makeSpeechTurn('patient', 10_000, 'Rather better.'),
            makeSpeechTurn('unassigned', 20_000, 'I sleep more.'),
        ]);

        expect(lines).toHaveLength(2);
        expect(lines[0].speaker).toBe(Speaker.Patient);
        expect(lines[1].speaker).toBe(Speaker.Patient);
    });

    it('pads sub-ten-second times and keeps minutes above 59 readable', () => {
        const lines = display.linesOf([
            makeSpeechTurn('patient', 5_000, 'Early turn.'),
            makeSpeechTurn('patient', 3_661_000, 'Late turn.'),
        ]);

        expect(lines[0].time).toBe('00:05');
        expect(lines[1].time).toBe('61:01');
    });

    it('builds a neutral voice without measures, shift or habit', () => {
        const voice = display.neutralVoiceOf(3_120_000);

        expect(voice.measures).toHaveLength(0);
        expect(voice.getNbOutOfHabit()).toBe(0);
        expect(voice.jointShift).toBeNull();
        expect(voice.rejected).toHaveLength(0);
        expect(voice.pitch.values).toHaveLength(0);
        expect(voice.pitch.scaleMin).toBe(0);
        expect(voice.pitch.scaleMax).toBe(0);
        expect(voice.status.hasHabit()).toBe(false);
        expect(voice.durationMinutes).toBe(52);
    });

    it('titles the fiche from the encounter creation date, patient and duration read from the locale', () => {
        expect(display.patientName()).toBe('Subject');
        expect(display.titleOf(makeEncounter().getCreatedAt())).toBe('Wednesday 4 Nov · 10:30');
        expect(display.durationOf(3_120_000)).toBe('52 min');
    });
});
