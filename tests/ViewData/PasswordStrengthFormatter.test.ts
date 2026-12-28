import { Localization } from '@/Localization';
import { PasswordStrengthFormatter } from '@/ViewData';

const localization = new Localization();
const display = new PasswordStrengthFormatter(localization);
const ll = localization.getLL();

describe('PasswordStrengthFormatter', () => {
    it('hides the label and empties the bar without a password', () => {
        const reading = display.getReading('');

        expect(reading.progress).toBe(0);
        expect(reading.label).toBe('');
    });

    it('maps the weakest password to the first quarter and label', () => {
        const reading = display.getReading('password');

        expect(reading.progress).toBe(0.25);
        expect(reading.label).toBe(ll.vault.strength0());
    });

    it('maps a medium password to the third quarter and label', () => {
        const reading = display.getReading('Tr0ub4dor&3');

        expect(reading.progress).toBe(0.75);
        expect(reading.label).toBe(ll.vault.strength2());
    });

    it('maps a strong password to the full bar and label', () => {
        const reading = display.getReading('Correct-Horse-Battery-Staple-42!');

        expect(reading.progress).toBe(1);
        expect(reading.label).toBe(ll.vault.strength3());
    });
});
