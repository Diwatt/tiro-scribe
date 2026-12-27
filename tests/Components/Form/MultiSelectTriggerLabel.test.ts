import { MultiSelectTriggerLabel } from '@/Components/Form/MultiSelectTriggerLabel';

const OPTIONS = [
    { value: 'fr', label: 'French' },
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Spanish' },
    { value: 'de', label: 'German' },
];

describe('MultiSelectTriggerLabel', () => {
    it('prompts a selection when nothing is selected', () => {
        expect(MultiSelectTriggerLabel.resolve([], OPTIONS)).toBe('Select…');
    });

    it('lists the label of a single selection', () => {
        expect(MultiSelectTriggerLabel.resolve(['en'], OPTIONS)).toBe('English');
    });

    it('lists every selection up to the listed maximum', () => {
        expect(MultiSelectTriggerLabel.resolve(['fr', 'de', 'es'], OPTIONS)).toBe('French, German, Spanish');
    });

    it('keeps only the first two selections above the listed maximum', () => {
        expect(MultiSelectTriggerLabel.resolve(['fr', 'de', 'es', 'en'], OPTIONS)).toBe('French, German +2 more');
    });

    it('falls back to the raw value of a selection missing from the options', () => {
        expect(MultiSelectTriggerLabel.resolve(['unknown'], OPTIONS)).toBe('unknown');
    });
});
