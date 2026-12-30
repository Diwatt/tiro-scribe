import dayjs from 'dayjs';
import { NamedSubject, NumberedSubject } from '@/Entity';
import { EncounterPreview } from '@/ViewModel/Encounter/List/Value/EncounterPreview';
import { EncounterPreviewSource } from '@/ViewModel/Encounter/List/Value/EncounterPreviewSource';

describe('EncounterPreview.fromSource', () => {
    it('builds the row from the source identity, excerpt and colour key', () => {
        const preview = EncounterPreview.fromSource(
            new EncounterPreviewSource(
                'uuid-1',
                dayjs('2026-11-04T10:30:00'),
                'Opening words.',
                new NamedSubject('patient-3', 'The Wolf Man'),
            ),
            'The Wolf Man',
            'M',
            '4 Nov · 10:30',
        );

        expect(preview.id).toBe('uuid-1');
        expect(preview.patientName).toBe('The Wolf Man');
        expect(preview.patientInitial).toBe('M');
        expect(preview.when).toBe('4 Nov · 10:30');
        expect(preview.excerpt).toBe('Opening words.');
        expect(preview.nbOutOfHabit).toBe(0);
        expect(preview.patientKey).toBe('patient-3');
    });

    it('keeps the numbered subject uuid as colour key', () => {
        const preview = EncounterPreview.fromSource(
            new EncounterPreviewSource('uuid-2', dayjs('2026-11-04T10:30:00'), '', new NumberedSubject('patient-4', 4)),
            'Subject 4',
            '4',
            '4 Nov · 10:30',
        );

        expect(preview.patientKey).toBe('patient-4');
    });

    it('falls back to an empty colour key when the source has none', () => {
        const preview = EncounterPreview.fromSource(
            new EncounterPreviewSource('uuid-1', dayjs('2026-11-04T10:30:00'), ''),
            'Subject',
            'S',
            '4 Nov · 10:30',
        );

        expect(preview.excerpt).toBe('');
        expect(preview.patientKey).toBe('');
    });
});
