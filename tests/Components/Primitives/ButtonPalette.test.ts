import { ButtonKind } from '@/Components/Primitives/ButtonKind';
import { ButtonPalette } from '@/Components/Primitives/ButtonPalette';
import { PaperInk } from '@/theme/PaperInk';

describe('ButtonPalette', () => {
    it('uses ink with card text for primary buttons', () => {
        const palette = ButtonPalette.of(ButtonKind.Primary);
        expect(palette.background).toBe(PaperInk.INK);
        expect(palette.text).toBe(PaperInk.CARD);
    });

    it('uses light ground with night text on dark screens', () => {
        const palette = ButtonPalette.of(ButtonKind.Light);
        expect(palette.background).toBe(PaperInk.NIGHT_TEXT);
        expect(palette.text).toBe(PaperInk.NIGHT);
    });

    it('draws a stone outline on card for outline buttons', () => {
        const palette = ButtonPalette.of(ButtonKind.Outline);
        expect(palette.background).toBe(PaperInk.CARD);
        expect(palette.border).toBe(PaperInk.LINE_BUTTON);
    });

    it('draws a danger outline on card with danger ink', () => {
        const palette = ButtonPalette.of(ButtonKind.DangerOutline);
        expect(palette.background).toBe(PaperInk.CARD);
        expect(palette.text).toBe(PaperInk.DANGER_INK);
        expect(palette.border).toBe(PaperInk.DANGER);
    });

    it('fills disabled buttons with stone and muted text', () => {
        expect(ButtonPalette.DISABLED.background).toBe(PaperInk.LINE_BUTTON);
        expect(ButtonPalette.DISABLED.text).toBe(PaperInk.TEXT_MUTED);
    });
});
