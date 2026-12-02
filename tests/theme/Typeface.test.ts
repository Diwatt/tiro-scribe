import { Typeface } from '@/theme/Typeface';

describe('Typeface', () => {
    it('uses regular Plex Sans when no weight is given', () => {
        expect(Typeface.resolve(undefined).fontFamily).toBe('IBMPlexSans_400Regular');
    });

    it('keeps an explicit font family untouched', () => {
        const style = { fontFamily: 'serif', fontWeight: '700' as const };
        expect(Typeface.resolve(style)).toBe(style);
    });

    it('turns the weight into the matching family and drops fontWeight', () => {
        expect(Typeface.resolve({ fontSize: 15, fontWeight: '600' })).toEqual({
            fontSize: 15,
            fontFamily: 'IBMPlexSans_600SemiBold',
            fontWeight: undefined,
            fontStyle: undefined,
        });
    });

    it('sets tabular numbers in Plex Mono', () => {
        expect(Typeface.resolve({ fontVariant: ['tabular-nums'], fontWeight: '500' }).fontFamily).toBe('IBMPlexMono_500Medium');
    });

    it('uses the italic Plex Sans face for italic text', () => {
        expect(Typeface.resolve({ fontStyle: 'italic' }).fontFamily).toBe('IBMPlexSans_400Regular_Italic');
    });

    it('has no italic for Plex Mono', () => {
        expect(Typeface.getFamily('400', true, true)).toBe('IBMPlexMono_400Regular');
    });

    it.each([
        ['100', '300Light'],
        ['light', '300Light'],
        ['500', '500Medium'],
        ['semibold', '600SemiBold'],
        ['bold', '700Bold'],
        ['800', '700Bold'],
        ['normal', '400Regular'],
    ] as const)('maps weight %s to %s', (weight, suffix) => {
        expect(Typeface.getFamily(weight, false, false)).toBe(`IBMPlexSans_${suffix}`);
    });
});
