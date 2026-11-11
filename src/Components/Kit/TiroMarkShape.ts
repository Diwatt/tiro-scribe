/**
 * Geometry of the Tiro mark: "the feather writes the voice". A long, slightly asymmetric bird feather with two
 * splits in its vanes and a bevel-cut quill; under its nib, the voice is traced as bars that fade into two dots.
 * The feather lives in its own frame (quill base at origin, tip up), rotated and translated into the 64 × 64 box;
 * the trace is drawn directly in box coordinates.
 */
export class TiroMarkShape {
    public static readonly ANGLE = 40;
    public static readonly BAR_WIDTH = 2.6;
    public static readonly BARS: ReadonlyArray<string> = [
        'M20.5 46V49',
        'M25.1 43.5V51.5',
        'M29.7 41V54',
        'M34.3 44V51',
        'M38.9 42.5V52.5',
        'M43.5 45.5V49.5',
    ];
    public static readonly BODY =
        'M0 -5C7 -9 12.5 -18 12.5 -29C12.5 -40 7 -50 -3 -58C-6 -50 -8.5 -40 -8.5 -30C-8.5 -19 -5 -10 0 -5Z';
    public static readonly DOTS: ReadonlyArray<string> = [
        'M46.8 47.5A1.3 1.3 0 1 0 49.4 47.5A1.3 1.3 0 1 0 46.8 47.5Z',
        'M51.7 47.5A1 1 0 1 0 53.7 47.5A1 1 0 1 0 51.7 47.5Z',
    ];
    public static readonly NOTCHES: ReadonlyArray<string> = ['M14.3 -19.6L9.4 -22.6L14.3 -25.4Z', 'M-10.6 -35.6L-5.7 -38.6L-10.6 -41.4Z'];
    public static readonly OFFSET_X = 17.26;
    public static readonly OFFSET_Y = 40.96;
    public static readonly QUILL = 'M-1.9 -6L1.9 -6L1.9 5.2L-1.9 12.2Z';
    public static readonly SCALE = 0.62;
    public static readonly SMALL_SIZE = 32;
    public static readonly SMALL_SIZE_BOOST = 1.3;
    public static readonly VIEW_BOX = '0 0 64 64';

    public static barWidth(size: number): number {
        return TiroMarkShape.BAR_WIDTH * TiroMarkShape.boost(size);
    }

    public static strokeWidth(baseWidth: number, size: number): number {
        return (baseWidth * TiroMarkShape.boost(size)) / TiroMarkShape.SCALE;
    }

    public static transform(): string {
        return `translate(${TiroMarkShape.OFFSET_X} ${TiroMarkShape.OFFSET_Y}) rotate(${TiroMarkShape.ANGLE}) scale(${TiroMarkShape.SCALE})`;
    }

    private static boost(size: number): number {
        return size < TiroMarkShape.SMALL_SIZE ? TiroMarkShape.SMALL_SIZE_BOOST : 1;
    }
}
