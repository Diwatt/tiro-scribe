import { Speaker } from '@/Components';
import { EncounterPreviewSource } from '@/ViewData/Encounter/EncounterPreviewSource';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { TurnCueKind } from '@/ViewData/Encounter/TurnCue';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { Encounter, EncounterSummary, RecoveryStatus, SpeechTurn, SummaryBlock } from '@/Entity';
import dayjs from 'dayjs';

const localization = new Localization();
const display = new EncounterScreenFormatter(localization, new TurnTimingResolver());

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({ therapistId: 'therapist-1',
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
    endTimeMs: number = startTimeMs + 1_500,
): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, endTimeMs, text, speakerLabel, confidence, null, speakerConfidence);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

describe('EncounterScreenFormatter', () => {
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

    it('attaches the response delay cue to the patient answer', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('therapist', 10_000, 'How are you?', null, 0.9, 11_000),
            makeSpeechTurn('patient', 12_500, 'Better.', null, 0.9, 13_500),
        ]);

        expect(lines[1].timing.cue?.kind).toBe(TurnCueKind.ResponseDelay);
        expect(lines[1].timing.cue?.durationMs).toBe(1_500);
    });

    it('attaches a long silence cue between turns that are not an answer pair', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 14_000, 'Good.', null, 0.9, 15_000),
        ]);

        expect(lines[1].timing.cue?.kind).toBe(TurnCueKind.Silence);
        expect(lines[1].timing.cue?.durationMs).toBe(3_000);
    });

    it('attaches an overlap cue when the next turn starts before the previous ends', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('therapist', 10_000, 'And at the weekend, do you', null, 0.9, 12_000),
            makeSpeechTurn('patient', 11_500, 'The weekend is the same.', null, 0.9, 13_000),
        ]);

        expect(lines[1].timing.cue?.kind).toBe(TurnCueKind.Overlap);
        expect(lines[1].timing.cue?.durationMs).toBe(500);
    });

    it('leaves the first turn without a timing cue', () => {
        const lines = display.getLinesOf([makeSpeechTurn('therapist', 10_000, 'Hello.')]);

        expect(lines[0].timing.cue).toBeNull();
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
        const preview = display.getPreviewOf(
            new EncounterPreviewSource(ENCOUNTER_UUID, dayjs('2026-11-04T10:30:00'), 'Opening words.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.when).toContain('10:30');
    });

    it('reads the recent list date as day and month, never the repeated weekday', () => {
        const preview = display.getPreviewOf(
            new EncounterPreviewSource(ENCOUNTER_UUID, dayjs('2026-11-04T10:30:00'), 'Opening words.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.when).toBe(`4 Nov · 10:30`);
    });

    it('adds the year when the encounter is not from the current year', () => {
        const preview = display.getPreviewOf(
            new EncounterPreviewSource(ENCOUNTER_UUID, dayjs('2025-11-04T10:30:00'), 'Older encounter.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.when).toBe('4 Nov 2025 · 10:30');
    });

    it('formats a stored UTC dayjs in the reader local clock, not raw UTC', () => {
        const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');
        // Derived from the runner's clock: no fixed timezone, yet raw UTC leaks off-UTC.
        const expectedLocalTime = createdAt.local().format('HH:mm');

        const title = display.getTitleOf(createdAt);
        const preview = display.getPreviewOf(
            new EncounterPreviewSource(ENCOUNTER_UUID, createdAt, 'Local clock check.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(title).toContain(expectedLocalTime);
        expect(preview.when).toContain(expectedLocalTime);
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

    it('maps the clinical summary paragraphs and completion state', () => {
        const summary = new EncounterSummary({ encounterId: 'encounter-1',
            text: 'Le patient dort mal.\n\nIl craint l\'abandon.',
            blocks: [],
            isComplete: true,
        });
        const displaySummary = display.getSummaryOf(summary);

        expect(displaySummary?.paragraphs).toEqual(['Le patient dort mal.', 'Il craint l\'abandon.']);
        expect(displaySummary?.isComplete).toBe(true);
    });

    it('reports an incomplete summary with its map block count', () => {
        const summary = new EncounterSummary({ encounterId: 'encounter-1',
            blocks: [new SummaryBlock(0, 0, 60_000, 'premier'), new SummaryBlock(1, 60_000, 120_000, 'second')],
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

    it('abbreviates the month in the French title format', () => {
        const french = localization.getTranslationFunctions('fr');

        expect(french.encounterScreen.titleFormat()).toBe('dddd D MMM · HH:mm');
    });

    it('names the patient from its creation rank pseudonym', () => {
        expect(display.getPatientName(3)).toBe(
            localized((translation) => translation.patientList.pseudonym({ number: 3 })),
        );
    });

    it('names the patient from its memorable label when set', () => {
        expect(display.getPatientName(3, 'The Wolf Man')).toBe('The Wolf Man');
    });

    it('falls back to the pseudonym when the memorable label is blank', () => {
        expect(display.getPatientName(3, '   ')).toBe(
            localized((translation) => translation.patientList.pseudonym({ number: 3 })),
        );
    });

    it('names the preview subject from its creation rank', () => {
        const preview = display.getPreviewOf(
            new EncounterPreviewSource('uuid-1', dayjs.utc('2026-11-04T10:30:00.000Z'), 'Words.', 3, null, 'patient-3'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.patientName).toBe(
            localized((translation) => translation.patientList.pseudonym({ number: 3 })),
        );
        expect(preview.getInitial()).toBe('3');
        expect(preview.patientKey).toBe('patient-3');
    });

    it('prefers the memorable label on a preview row and keeps the stable colour key', () => {
        const preview = display.getPreviewOf(
            new EncounterPreviewSource('uuid-1', dayjs.utc('2026-11-04T10:30:00.000Z'), 'Words.', 3, 'The Wolf Man', 'patient-3'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.patientName).toBe('The Wolf Man');
        expect(preview.getInitial()).toBe('M');
        expect(preview.patientKey).toBe('patient-3');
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

    it('builds a home preview row from the encounter identity, date and excerpt', () => {
        const preview = display.getPreviewOf(
            new EncounterPreviewSource('uuid-1', dayjs('2026-11-04T10:30:00'), 'Back on the week'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.id).toBe('uuid-1');
        expect(preview.patientName).toBe('Subject');
        expect(preview.when).toBe('4 Nov · 10:30');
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

    it('hides the timing legend when no line carries a cue', () => {
        const lines = display.getLinesOf([makeSpeechTurn('therapist', 10_000, 'Hello.')]);

        expect(display.getTimingNoteOf(lines)).toBeNull();
    });

    it('names only the silence cue on a transcript with silences alone', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 14_000, 'Good.', null, 0.9, 15_000),
        ]);

        expect(display.getTimingNoteOf(lines)).toBe(
            'Timing cues: silences over 2 s.',
        );
    });

    it('names only the overlap cue on a transcript with overlaps alone', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 10_500, 'Good.', null, 0.9, 12_000),
        ]);

        expect(display.getTimingNoteOf(lines)).toBe('Timing cues: overlaps.');
    });

    it('lists every cue kind present in pipeline order', () => {
        const lines = display.getLinesOf([
            makeSpeechTurn('therapist', 10_000, 'How are you?', null, 0.9, 11_000),
            makeSpeechTurn('patient', 12_500, 'Better.', null, 0.9, 13_500),
            makeSpeechTurn('patient', 20_000, 'And calmer.', null, 0.9, 21_000),
            makeSpeechTurn('therapist', 20_500, 'Good.', null, 0.9, 22_000),
        ]);

        expect(display.getTimingNoteOf(lines)).toBe('Timing cues: response delay, silences over 2 s, overlaps.');
    });
});
