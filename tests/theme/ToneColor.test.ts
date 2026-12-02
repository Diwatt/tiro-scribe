import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { ToneColor } from '@/theme/ToneColor';

describe('ToneColor', () => {
    it('maps accent to the soft accent ground', () => {
        expect(ToneColor.of(Tone.Accent)).toEqual(expect.objectContaining({ background: PaperInk.ACCENT_SOFT, foreground: PaperInk.ACCENT_DEEP }));
    });

    it('maps danger to the soft danger ground', () => {
        expect(ToneColor.of(Tone.Danger).foreground).toBe(PaperInk.DANGER_INK);
    });

    it('maps ochre to the soft ochre ground', () => {
        expect(ToneColor.of(Tone.Ochre).background).toBe(PaperInk.OCHRE_SOFT);
    });

    it('maps pending to the soft sky ground', () => {
        expect(ToneColor.of(Tone.Pending)).toEqual(expect.objectContaining({ background: PaperInk.PENDING_SOFT, foreground: PaperInk.PENDING_INK }));
    });

    it('maps privacy to the soft sage ground', () => {
        expect(ToneColor.of(Tone.Privacy)).toEqual(expect.objectContaining({ background: PaperInk.PRIVACY_SOFT, foreground: PaperInk.PRIVACY_INK }));
    });

    it('maps progress to the soft mint ground', () => {
        expect(ToneColor.of(Tone.Progress)).toEqual(expect.objectContaining({ background: PaperInk.PROGRESS_SOFT, foreground: PaperInk.PROGRESS_INK }));
    });

    it('maps the therapist to the soft lavender ground', () => {
        expect(ToneColor.of(Tone.You)).toEqual(expect.objectContaining({ background: PaperInk.YOU_SOFT, foreground: PaperInk.YOU_INK }));
    });

    it('falls back to the neutral chip', () => {
        expect(ToneColor.of(Tone.Neutral).background).toBe(PaperInk.CHIP);
    });
});
