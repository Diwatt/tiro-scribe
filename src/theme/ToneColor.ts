import { PaperInk } from './PaperInk';
import { Tone } from './Tone';

/** Background and foreground pair for a semantic tone. */
export class ToneColor {
    private constructor(
        public readonly background: string,
        public readonly foreground: string,
    ) {}

    public static of(tone: Tone): ToneColor {
        switch (tone) {
            case Tone.Accent:
                return new ToneColor(PaperInk.ACCENT_SOFT, PaperInk.ACCENT_DEEP);
            case Tone.Danger:
                return new ToneColor(PaperInk.DANGER_SOFT, PaperInk.DANGER_INK);
            case Tone.Ochre:
                return new ToneColor(PaperInk.OCHRE_SOFT, PaperInk.OCHRE_INK);
            case Tone.Pending:
                return new ToneColor(PaperInk.PENDING_SOFT, PaperInk.PENDING_INK);
            case Tone.Privacy:
                return new ToneColor(PaperInk.PRIVACY_SOFT, PaperInk.PRIVACY_INK);
            case Tone.Progress:
                return new ToneColor(PaperInk.PROGRESS_SOFT, PaperInk.PROGRESS_INK);
            case Tone.You:
                return new ToneColor(PaperInk.YOU_SOFT, PaperInk.YOU_INK);
            default:
                return new ToneColor(PaperInk.CHIP, PaperInk.INK);
        }
    }
}
