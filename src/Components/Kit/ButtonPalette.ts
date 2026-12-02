import { PaperInk } from '@/theme/PaperInk';
import { ButtonKind } from './ButtonKind';

/** Colors of a pill button for a given kind. */
export class ButtonPalette {
    public static readonly DISABLED = new ButtonPalette(PaperInk.TRACK, PaperInk.TEXT_MUTED, PaperInk.TRACK);

    private constructor(
        public readonly background: string,
        public readonly text: string,
        public readonly border: string,
    ) {}

    public static of(kind: ButtonKind): ButtonPalette {
        switch (kind) {
            case ButtonKind.Light:
                return new ButtonPalette(PaperInk.NIGHT_TEXT, PaperInk.NIGHT, PaperInk.NIGHT_TEXT);
            case ButtonKind.Tonal:
                return new ButtonPalette(PaperInk.ACCENT_SOFT, PaperInk.INK, PaperInk.ACCENT_SOFT);
            case ButtonKind.Outline:
                return new ButtonPalette(PaperInk.CARD, PaperInk.TEXT, PaperInk.LINE_STRONG);
            default:
                return new ButtonPalette(PaperInk.INK, PaperInk.CARD, PaperInk.INK);
        }
    }
}
