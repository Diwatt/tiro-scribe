import { PaperInk } from '@/theme/PaperInk';
import { ButtonKind } from './ButtonKind';

/** Colors of a pill button for a given kind. */
export class ButtonPalette {
    public static readonly DISABLED = new ButtonPalette(PaperInk.LINE_BUTTON, PaperInk.TEXT_MUTED, PaperInk.LINE_BUTTON);

    private constructor(
        public readonly background: string,
        public readonly text: string,
        public readonly border: string,
    ) {}

    public static of(kind: ButtonKind): ButtonPalette {
        switch (kind) {
            case ButtonKind.DangerOutline:
                return new ButtonPalette(PaperInk.CARD, PaperInk.DANGER_INK, PaperInk.DANGER);
            case ButtonKind.Light:
                return new ButtonPalette(PaperInk.NIGHT_TEXT, PaperInk.NIGHT, PaperInk.NIGHT_TEXT);
            case ButtonKind.Outline:
                return new ButtonPalette(PaperInk.CARD, PaperInk.TEXT, PaperInk.LINE_BUTTON);
            default:
                return new ButtonPalette(PaperInk.INK, PaperInk.CARD, PaperInk.INK);
        }
    }
}
