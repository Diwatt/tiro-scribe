/** Geometry of the recording voice circles, in the 390-wide reference frame centered on the timer. */
export class VoiceLevelGeometry {
    public static readonly ACTIVE_STROKE_WIDTH = 3;
    public static readonly CENTER = 195;
    public static readonly DASH_OPACITY = 0.26;
    public static readonly DASH_PATTERN = '2 7';
    public static readonly DASH_STROKE_WIDTH = 1.5;
    public static readonly DISC_AMPLITUDE = 88;
    public static readonly DISC_OPACITY = 0.13;
    public static readonly FLOOR_DBFS = -55;
    public static readonly IDEAL_RADIUS = 142;
    public static readonly LABEL_FONT_SIZE = 13;
    public static readonly LABEL_GAP = 8;
    public static readonly MAX_RADIUS = 186;
    public static readonly REST_RADIUS = 92;
    public static readonly SPAN_DBFS = 51;
    public static readonly STRONG_RADIUS = 176;
    public static readonly VIEW_SIZE = 390;
    public static readonly WEAK_RADIUS = 111;

    /** The 0-to-1 fraction of the disc amplitude for a dBFS level. */
    public static getRatioOf(dbfs: number): number {
        return VoiceLevelGeometry.clampRatio((dbfs - VoiceLevelGeometry.FLOOR_DBFS) / VoiceLevelGeometry.SPAN_DBFS);
    }

    /** The disc radius for a combined 0-to-1 motion ratio. */
    public static getRadiusOfRatio(ratio: number): number {
        return VoiceLevelGeometry.REST_RADIUS + VoiceLevelGeometry.DISC_AMPLITUDE * VoiceLevelGeometry.clampRatio(ratio);
    }

    /** The disc radius target for a dBFS level: rest at 92, capped at 186. */
    public static getRadiusOf(dbfs: number): number {
        return VoiceLevelGeometry.getRadiusOfRatio(VoiceLevelGeometry.getRatioOf(dbfs));
    }

    private static clampRatio(ratio: number): number {
        if (ratio <= 0) {
            return 0;
        }
        if (ratio >= 1) {
            return 1;
        }

        return ratio;
    }
}
