import dayjs from 'dayjs';
import { EncounterPreview } from '@/ViewData/Encounter/EncounterPreview';
import { EncounterPreviewSource } from '@/ViewData/Encounter/EncounterPreviewSource';

describe('EncounterPreview.fromSource', () => {
    it('builds the row from the source identity, excerpt and colour key', () => {
        const preview = EncounterPreview.fromSource(
            new EncounterPreviewSource(
                'uuid-1',
                dayjs('2026-11-04T10:30:00'),
                'Opening words.',
                3,
                'The Wolf Man',
                'patient-3',
            ),
            'The Wolf Man',
            '4 Nov · 10:30',
        );

        expect(preview.id).toBe('uuid-1');
        expect(preview.patientName).toBe('The Wolf Man');
        expect(preview.when).toBe('4 Nov · 10:30');
        expect(preview.excerpt).toBe('Opening words.');
        expect(preview.nbOutOfHabit).toBe(0);
        expect(preview.patientKey).toBe('patient-3');
    });

    it('falls back to an empty colour key when the source has none', () => {
        const preview = EncounterPreview.fromSource(
            new EncounterPreviewSource('uuid-1', dayjs('2026-11-04T10:30:00'), ''),
            'Subject',
            '4 Nov · 10:30',
        );

        expect(preview.excerpt).toBe('');
        expect(preview.patientKey).toBe('');
    });
});
