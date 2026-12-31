import { PatientColor } from '@/theme/PatientColor';

describe('PatientColor', () => {
    it('gives the same subject the same color every time', () => {
        expect(PatientColor.of('Sujet Lotus')).toBe(PatientColor.of('Sujet Lotus'));
    });

    it('always picks a color from the palette', () => {
        expect(PatientColor.PALETTE).toContain(PatientColor.of('Sujet Cèdre'));
    });

    it('falls back to the first color for an empty key', () => {
        expect(PatientColor.of('')).toBe(PatientColor.PALETTE[0]);
    });

    it('spreads different subjects over several colors', () => {
        const colors = new Set(['Lotus', 'Cèdre', 'Saule', 'Iris', 'Chêne', 'Lys'].map((name) => PatientColor.of(name)));
        expect(colors.size).toBeGreaterThan(1);
    });

    it('turns the color into an avatar style', () => {
        const color = PatientColor.PALETTE[1];
        expect(color.getAvatarStyle()).toEqual({ backgroundColor: color.background, color: color.foreground });
    });
});
