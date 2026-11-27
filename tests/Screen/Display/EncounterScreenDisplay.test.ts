import { Speaker } from '@/Components/Kit';
import { EncounterScreenDisplay } from '@/Screen/Display/EncounterScreenDisplay';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { Encounter, SpeechTurn } from '@/Entity';
import dayjs from 'dayjs';

const localization = new Localization();
const display = new EncounterScreenDisplay(localization);

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string, speakerConfidence: number | null = null): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, speakerLabel, 0.9, null, speakerConfidence);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

describe('EncounterScreenDisplay', () => {
    it('maps a therapist speech turn to a Speaker.Therapist line with a mm:ss time', () => {
        const lines = display.getLinesOf([makeSpeechTurn('therapist', 134_000, 'How has the week been?')]);

        expect(lines).toHaveLength(1);
        expect(lines[0].speaker).toBe(Speaker.Therapist);
        expect(lines[0].speakerLabel).toBe(localized((translation) => translation.encounter.you()));
        expect(lines[0].text).toBe('How has the week been?');
        expect(lines[0].time).toBe('02:14');
    });

    it('maps patient to Speaker.Patient and unattributed turns to Speaker.Patient', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('patient', 10_000, 'Rather better.'),
            makeSpeechTurn('unattributed', 20_000, 'I sleep more.'),
        ]);

        expect(lines).toHaveLength(2);
        expect(lines[0].speaker).toBe(Speaker.Patient);
        expect(lines[0].speakerLabel).toBe(localized((translation) => translation.encounter.patient()));
        expect(lines[1].speaker).toBe(Speaker.Patient);
        expect(lines[1].speakerLabel).toBe(localized((translation) => translation.encounter.patient()));
    });

    it('maps an unknown speaker label to Speaker.Patient', () => {
        const lines = display.getLinesOf([makeSpeechTurn('spk_9d2', 30_000, 'Hello.')]);

        expect(lines[0].speaker).toBe(Speaker.Patient);
    });

    it('pads sub-ten-second times and keeps minutes above 59 readable', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('patient', 5_000, 'Early turn.'),
            makeSpeechTurn('patient', 3_661_000, 'Late turn.'),
        ]);

        expect(lines[0].time).toBe('00:05');
        expect(lines[1].time).toBe('61:01');
    });

    it('marks an attribution below the display threshold as uncertain', () => {
        const lines = display.getLinesOf([makeSpeechTurn('therapist', 10_000, 'Doubtful turn.', 0.3)]);

        expect(lines[0].isAttributionUncertain).toBe(true);
    });

    it('marks an attribution at or above the display threshold as certain', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('therapist', 10_000, 'Measured span.', 0.5),
            makeSpeechTurn('patient', 20_000, 'Confident turn.', 0.9),
        ]);

        expect(lines[0].isAttributionUncertain).toBe(false);
        expect(lines[1].isAttributionUncertain).toBe(false);
    });

    it('never marks a turn without an attribution confidence as uncertain', () => {
        const lines = display.getLinesOf([makeSpeechTurn('unattributed', 10_000, 'No voice measured.')]);

        expect(lines[0].speaker).toBe(Speaker.Patient);
        expect(lines[0].isAttributionUncertain).toBe(false);
    });

    it('builds a neutral voice without measures, shift or habit', () => {
        const voice = display.getNeutralVoiceOf(3_120_000);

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
        expect(display.getPatientName()).toBe('Subject');
        expect(display.getTitleOf(makeEncounter().getCreatedAt())).toBe('Wednesday 4 Nov · 10:30');
        expect(display.getDurationOf(3_120_000)).toBe('52 min');
    });
});
