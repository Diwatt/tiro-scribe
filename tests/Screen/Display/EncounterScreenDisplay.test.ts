import { Speaker } from '@/Components/Kit';
import { EncounterScreenDisplay } from '@/Screen/Display/EncounterScreenDisplay';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { Encounter, EncounterSummary, RecoveryStatus, SpeechTurn, SummaryBlock, SummaryFact } from '@/Entity';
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

const makeSpeechTurn = (
    speakerLabel: string,
    startTimeMs: number,
    text: string,
    speakerConfidence: number | null = null,
    confidence = 0.9,
): SpeechTurn => new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, speakerLabel, confidence, null, speakerConfidence);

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

    it('marks a diluted speaker confidence as uncertain', () => {
        const lines = display.getLinesOf([makeSpeechTurn('therapist', 10_000, 'Doubtful turn.', 0.3)]);

        expect(lines[0].isUncertain).toBe(true);
    });

    it('marks a turn straddling two speakers as uncertain', () => {
        const lines = display.getLinesOf([makeSpeechTurn('patient', 10_000, 'Voices mixed here.', 0.85)]);

        expect(lines[0].isUncertain).toBe(true);
    });

    it('marks a speaker confidence at the display threshold as certain', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('patient', 10_000, 'Measured span.', 0.9),
            makeSpeechTurn('therapist', 20_000, 'Fully measured turn.', 0.95),
        ]);

        expect(lines[0].isUncertain).toBe(false);
        expect(lines[1].isUncertain).toBe(false);
    });

    it('marks a low ASR confidence as uncertain', () => {
        const lines = display.getLinesOf([makeSpeechTurn('patient', 10_000, 'Hesitant words.', null, 0.5)]);

        expect(lines[0].isUncertain).toBe(true);
    });

    it('marks a broken-loop confidence as uncertain', () => {
        const lines = display.getLinesOf([makeSpeechTurn('patient', 10_000, 'Stuck decode tail.', null, 0.2)]);

        expect(lines[0].isUncertain).toBe(true);
    });

    it('keeps a confident turn unmarked', () => {
        const lines = display.getLinesOf([makeSpeechTurn('patient', 10_000, 'Confident turn.', 0.9, 0.9)]);

        expect(lines[0].isUncertain).toBe(false);
    });

    it('shows the recent list date with the time so same-day benchs tell apart', () => {
        const preview = display.getPreviewOf(ENCOUNTER_UUID, dayjs('2026-11-04T10:30:00'), 'Opening words.');

        expect(preview.when).toContain('10:30');
    });

    it('formats a stored UTC dayjs in the reader local clock, not raw UTC', () => {
        const originalTimezone = process.env.TZ;
        process.env.TZ = 'Europe/Paris';
        try {
            const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');

            const title = display.getTitleOf(createdAt);
            const preview = display.getPreviewOf(ENCOUNTER_UUID, createdAt, 'Local clock check.');

            // 10:30 UTC reads 11:30 in Paris winter time - raw UTC would leak 10:30
            expect(title).toContain('11:30');
            expect(preview.when).toContain('11:30');
        } finally {
            process.env.TZ = originalTimezone;
        }
    });

    it('reads a legacy plain turn without missing-field errors and without a doubt mark', () => {
        const legacyTurn = {
            id: 'legacy-turn',
            startTime: 40_000,
            endTime: 42_000,
            text: 'Stored before the pipeline.',
            speakerLabel: 'unattributed',
            confidence: 0.9,
        } as unknown as SpeechTurn;
        const lines = display.getLinesOf([legacyTurn]);

        expect(lines[0].speaker).toBe(Speaker.Patient);
        expect(lines[0].isUncertain).toBe(false);
    });

    it('builds the speaker timeline with the binary speaker mapping', () => {
        const timeline = display.getSpeakerTimelineOf(
            [makeSpeechTurn('therapist', 60_000, 'You speak.'), makeSpeechTurn('unattributed', 120_000, 'The patient speaks.')],
            3_120_000,
        );

        expect(timeline.therapist.nbTurns).toBe(1);
        expect(timeline.patient.nbTurns).toBe(1);
        expect(timeline.patientShare).toBe(0.5);
        expect(timeline.isEmpty()).toBe(false);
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

    it('maps the clinical summary themes, facts and completion state', () => {
        const summary = new EncounterSummary({
            themes: ['sommeil'],
            facts: [new SummaryFact('Le patient dort mal.', 'turn-120000', 120_000, 123_000, 'patient')],
            blocks: [],
            isComplete: true,
        });
        const displaySummary = display.getSummaryOf(summary);

        expect(displaySummary?.themes).toEqual(['sommeil']);
        expect(displaySummary?.isComplete).toBe(true);
        expect(displaySummary?.facts).toHaveLength(1);
        expect(displaySummary?.facts[0].turnId).toBe('turn-120000');
        expect(displaySummary?.facts[0].time).toBe('02:00');
        expect(displaySummary?.facts[0].speakerLabel).toBe(localized((translation) => translation.encounter.patient()));
    });

    it('reports an incomplete summary with its map block count', () => {
        const summary = new EncounterSummary({
            blocks: [
                new SummaryBlock(0, 0, 60_000, ['sommeil'], []),
                new SummaryBlock(1, 60_000, 120_000, ['travail'], []),
            ],
            isComplete: false,
        });
        const displaySummary = display.getSummaryOf(summary);

        expect(displaySummary?.isComplete).toBe(false);
        expect(displaySummary?.nbBlocks).toBe(2);
    });

    it('returns no summary before the first block', () => {
        expect(display.getSummaryOf(null)).toBeNull();
    });

    it('titles the fiche from the encounter creation date, patient and duration read from the locale', () => {
        expect(display.getPatientName()).toBe('Subject');
        expect(display.getTitleOf(makeEncounter().getCreatedAt())).toBe(
            makeEncounter().getCreatedAt().local().format('dddd D MMM · HH:mm'),
        );
        expect(display.getDurationOf(3_120_000)).toBe('52 min');
    });

    it('surfaces the neutral recovery notice on an interrupted capture', () => {
        expect(display.getRecoveryNoticeOf(RecoveryStatus.Interrupted)).toBe(
            localized((translation) => translation.encounterScreen.recoveredRecordingNotice()),
        );
    });

    it('a clean ending carries no recovery notice', () => {
        expect(display.getRecoveryNoticeOf(null)).toBeNull();
    });

    it('the transcript empty state says no speech was detected', () => {
        expect(display.getNoSpeechNotice()).toBe(
            localized((translation) => translation.encounterScreen.noSpeechDetected()),
        );
    });

    it('builds a home preview row from the encounter identity, locale weekday and excerpt', () => {
        const preview = display.getPreviewOf('uuid-1', dayjs.utc('2026-11-04T10:30:00.000Z'), 'Back on the week');

        expect(preview.id).toBe('uuid-1');
        expect(preview.patientName).toBe('Subject');
        expect(preview.when).toMatch(/^Wednesday · \d{2}:\d{2}$/);
        expect(preview.excerpt).toBe('Back on the week');
        expect(preview.getInitial()).toBe('S');
    });

    it('formats the fiche rank caption from the locale and hides it while no patient is attached', () => {
        expect(display.getRankOf(3)).toBe(localized((translation) => translation.encounter.nth({ rank: 3 })));
        expect(display.getRankOf(null)).toBeNull();
    });

    it('formats the free-storage line from floored whole gigabytes', () => {
        expect(display.getFreeSpaceOf(43 * 1024 ** 3 + 512 * 1024 ** 2)).toBe('43 GB free');
    });
});
