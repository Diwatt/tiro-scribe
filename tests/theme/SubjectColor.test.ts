import { SubjectColor } from '@/theme/SubjectColor';

describe('SubjectColor', () => {
    it('gives the same subject the same color every time', () => {
        expect(SubjectColor.of('Sujet Lotus')).toBe(SubjectColor.of('Sujet Lotus'));
    });

    it('always picks a color from the palette', () => {
        expect(SubjectColor.PALETTE).toContain(SubjectColor.of('Sujet Cèdre'));
    });

    it('falls back to the first color for an empty key', () => {
        expect(SubjectColor.of('')).toBe(SubjectColor.PALETTE[0]);
    });

    it('spreads different subjects over several colors', () => {
        const colors = new Set(['Lotus', 'Cèdre', 'Saule', 'Iris', 'Chêne', 'Lys'].map((name) => SubjectColor.of(name)));
        expect(colors.size).toBeGreaterThan(1);
    });

    it('turns the color into an avatar style', () => {
        const color = SubjectColor.PALETTE[1];
        expect(color.getAvatarStyle()).toEqual({ backgroundColor: color.background, color: color.foreground });
    });
});
