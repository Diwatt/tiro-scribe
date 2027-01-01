import { TherapistNamingThreshold } from './TherapistNamingThreshold';

/**
 * DiarizationCalibration - the calibrated thresholds of the speaker pass: the
 * phrase reliability floor, the margin scale of the confidence, the mono-voice
 * guard and the naming threshold. Build it through calibrated(); the values are
 * calibration results, never updated per deployment.
 */
export class DiarizationCalibration {
    /** The margin scale of the phrase confidence: a toss-up lands in the gray
     * band at 0.5, a net margin of 0.03 clears the display's doubt mark. */
    public static readonly CALIBRATED_CONFIDENCE_MARGIN_SCALE = 74;
    /** The confidence a too-short phrase carries when its label was deduced
     * from a neighboring phrase instead of measured. */
    public static readonly CALIBRATED_DEDUCED_CONFIDENCE = 0.3;
    /** Below this duration a CAM++ voiceprint is not reliable enough: it
     * neither seeds a voice nor joins the patient fingerprint, and its
     * label is deduced from the neighbors. */
    public static readonly CALIBRATED_MIN_PHRASE_MS = 1000;
    /** Two centroids at least this similar mean one voice, not two: the guard
     * a 2-means split of a single voice always falls into. Two real voices in
     * an average room sit far below it. */
    public static readonly CALIBRATED_MONO_SPEAKER_ABOVE = 0.95;
    /** A phrase at or above this confidence carries a net margin over the other
     * voice: only those join the patient fingerprint, whose ambiguous phrases
     * would smear it. */
    public static readonly CALIBRATED_NET_MARGIN_ABOVE = 0.9;
    /** Gross naming floor: a genuine near-field enrollment clears it, a
     * stranger stays below. Measured on the mean-centred, same-channel regime
     * production runs in. */
    public static readonly CALIBRATED_THERAPIST_NAMING_FLOOR = 0.55;
    /** The least gap between the two voices' biocode similarities that still
     * names the closer one therapist; below it doubt keeps them all patient. */
    public static readonly CALIBRATED_THERAPIST_NAMING_MARGIN = 0.10;
    /** The median window over the consecutive phrase labels that assigns each
     * phrase to its neighbourhood's majority voice; w3 keeps the patient's
     * short turns. */
    public static readonly CALIBRATED_MEDIAN_WINDOW_PHRASES = 3;

    public constructor(
        public readonly confidenceMarginScale: number,
        public readonly deducedConfidence: number,
        public readonly minPhraseMs: number,
        public readonly monoSpeakerAbove: number,
        public readonly netMarginAbove: number,
        public readonly therapistNaming: TherapistNamingThreshold,
        public readonly medianWindowPhrases: number,
    ) {}

    /** The calibrated values of the 01/12 iPad Pro campaign. */
    public static calibrated(): DiarizationCalibration {
        return new DiarizationCalibration(
            DiarizationCalibration.CALIBRATED_CONFIDENCE_MARGIN_SCALE,
            DiarizationCalibration.CALIBRATED_DEDUCED_CONFIDENCE,
            DiarizationCalibration.CALIBRATED_MIN_PHRASE_MS,
            DiarizationCalibration.CALIBRATED_MONO_SPEAKER_ABOVE,
            DiarizationCalibration.CALIBRATED_NET_MARGIN_ABOVE,
            new TherapistNamingThreshold(
                DiarizationCalibration.CALIBRATED_THERAPIST_NAMING_FLOOR,
                DiarizationCalibration.CALIBRATED_THERAPIST_NAMING_MARGIN,
            ),
            DiarizationCalibration.CALIBRATED_MEDIAN_WINDOW_PHRASES,
        );
    }
}
