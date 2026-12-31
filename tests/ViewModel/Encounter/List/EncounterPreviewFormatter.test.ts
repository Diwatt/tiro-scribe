import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { NamedPatient, NumberedPatient } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import { LoadedEncounterPreview } from '@/ViewModel/Encounter/List/Value/LoadedEncounterPreview';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(
    localization,
    new EncounterHeadingFormatter(localization),
);
const display = new EncounterPreviewFormatter(localization, patientFormatter);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

describe('EncounterPreviewFormatter', () => {
    it('shows the recent list date with the time so same-day benchs tell apart', () => {
        const preview = display.getPreview(
            new LoadedEncounterPreview('uuid-1', dayjs('2026-11-04T10:30:00'), 'Opening words.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.when).toContain('10:30');
    });

    it('reads the recent list date as day and month, never the repeated weekday', () => {
        const preview = display.getPreview(
            new LoadedEncounterPreview('uuid-1', dayjs('2026-11-04T10:30:00'), 'Opening words.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.when).toBe('4 Nov · 10:30');
    });

    it('adds the year when the encounter is not from the current year', () => {
        const preview = display.getPreview(
            new LoadedEncounterPreview('uuid-1', dayjs('2025-11-04T10:30:00'), 'Older encounter.'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.when).toBe('4 Nov 2025 · 10:30');
    });

    it('formats a stored UTC dayjs in the reader local clock, not raw UTC', () => {
        const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');
        // Derived from the runner's clock: no fixed timezone, yet raw UTC leaks off-UTC.
        const expectedLocalTime = createdAt.local().format('HH:mm');

        expect(display.getPreviewDate(createdAt, dayjs('2026-12-27T12:00:00'))).toContain(expectedLocalTime);
    });

    it('builds a home preview row from the encounter identity, date and excerpt', () => {
        const preview = display.getPreview(
            new LoadedEncounterPreview('uuid-1', dayjs('2026-11-04T10:30:00'), 'Back on the week'),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.id).toBe('uuid-1');
        expect(preview.patientName).toBe(localized((translation) => translation.encounterScreen.defaultPatientName()));
        expect(preview.when).toBe('4 Nov · 10:30');
        expect(preview.excerpt).toBe('Back on the week');
        expect(preview.patientInitial).toBe(
            localized((translation) => translation.encounterScreen.defaultPatientName()).slice(0, 2).toUpperCase(),
        );
    });

    it('names the preview subject from its creation rank', () => {
        const preview = display.getPreview(
            new LoadedEncounterPreview('uuid-1', dayjs.utc('2026-11-04T10:30:00.000Z'), 'Words.', new NumberedPatient('patient-3', 3)),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.patientName).toBe(
            localized((translation) => translation.patientList.pseudonym({ number: 3 })),
        );
        expect(preview.patientInitial).toBe(
            localized((translation) => translation.patientList.pseudonym({ number: 3 })).charAt(0).toUpperCase() +
                '3',
        );
        expect(preview.patientKey).toBe('patient-3');
    });

    it('prefers the memorable label on a preview row and keeps the stable colour key', () => {
        const preview = display.getPreview(
            new LoadedEncounterPreview(
                'uuid-1',
                dayjs.utc('2026-11-04T10:30:00.000Z'),
                'Words.',
                new NamedPatient('patient-3', 'The Wolf Man'),
            ),
            dayjs('2026-12-27T12:00:00'),
        );

        expect(preview.patientName).toBe('The Wolf Man');
        expect(preview.patientInitial).toBe('TM');
        expect(preview.patientKey).toBe('patient-3');
    });
});
