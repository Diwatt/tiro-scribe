/**
 * DiarizationCalibration - the calibrated thresholds of the speaker pass: the
 * phrase reliability floor, the margin scale of the phrase confidence, the
 * net-margin gate of the patient fingerprint, the mono-voice guard, the gross
 * therapist naming floor, the naming margin of the two voices and the deduced
 * confidence of short phrases. Build
 * it through calibrated(): the values are calibration results, update them only
 * from a new calibration campaign, never per deployment.
 */
export class DiarizationCalibration {
    /** The margin scale of the phrase confidence: sigmoid(74 × 0.03) ≈ 0.9,
     * so a Ward margin of 0.03 already clears the display's doubt mark and a
     * toss-up lands in the gray band at 0.5. Recalibrated on 04/12 from 40
     * (gray band at margin 0.055) on the bimodal iPad autopsy
     * (fixtures-local/diarlab/uncertain_autopsy.py): podcast_16k drops from
     * 41 to 16 uncertain turns, 88 % of the rescued mono-speaker turns are
     * correct against pyannote, the residual being true two-voice overlaps -
     * labels never move, only the doubt. */
    public static readonly CALIBRATED_CONFIDENCE_MARGIN_SCALE = 74;
    /** The confidence a too-short phrase carries when its label was deduced
     * from a neighboring phrase instead of measured. */
    public static readonly CALIBRATED_DEDUCED_CONFIDENCE = 0.3;
    /** Below this duration a CAM++ voiceprint is not reliable enough: it
     * neither seeds a voice nor joins the patient fingerprint, and its
     * label is deduced from the neighbors. */
    public static readonly CALIBRATED_MIN_PHRASE_MS = 1000;
    /** Two centroids at least this similar mean one voice, not two: the guard
     * a 2-means split of a single voice always falls into (both halves are
     * the same words). Coarse bound calibrated on the 01/12 iPad runs - two
     * real voices in an average room sit far below it. */
    public static readonly CALIBRATED_MONO_SPEAKER_ABOVE = 0.95;
    /** A phrase at or above this confidence carries a net margin over the
     * other voice: only those join the patient fingerprint (the ambiguous
     * ones would smear it). Aligned with the display's doubt mark through the
     * same confidence scale. */
    public static readonly CALIBRATED_NET_MARGIN_ABOVE = 0.9;
    /** Gross naming floor recalibrated on 03/12 on the mean-centred front-end,
     * the same-channel regime production runs in
     * (fixtures-local/diarlab/calibrate_final_thresholds.py): a real near-field
     * onboarding enrollment scores 0.628 against its own session's therapist
     * centroid, a different voice on the same channel 0.33-0.61, a stranger
     * far below - 0.55 keeps every genuine enrollment above it and every
     * stranger below. The previous 0.75 came from the un-centred harness scale
     * and cut genuine enrollments. */
    public static readonly CALIBRATED_THERAPIST_NAMING_FLOOR = 0.55;
    /** The least gap between the two voices' biocode similarities that still
     * names the closer one therapist: below it the voices cannot be told
     * apart against the biocode and doubt keeps them all patient. Recalibrated
     * on 03/12 (mean-centred front-end, same-channel): a correct enrollment
     * clears 0.213-0.296 between the two Ward centroids - 0.10 keeps the two
     * real conditions well above it while still refusing toss-ups. */
    public static readonly CALIBRATED_THERAPIST_NAMING_MARGIN = 0.10;
    /** The median window over the consecutive phrase labels that assigns each
     * phrase to its neighbourhood's majority voice. Offline bench 01/12/2026
     * (podcast_16k.wav against pyannote 3.1, fixtures-local/gate_check.py):
     * patient recall 80% at w3 versus 77% at w5 - w3 keeps the patient's short
     * turns. */
    public static readonly CALIBRATED_MEDIAN_WINDOW_PHRASES = 3;

    public constructor(
        public readonly confidenceMarginScale: number,
        public readonly deducedConfidence: number,
        public readonly minPhraseMs: number,
        public readonly monoSpeakerAbove: number,
        public readonly netMarginAbove: number,
        public readonly therapistNamingFloor: number,
        public readonly therapistNamingMargin: number,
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
            DiarizationCalibration.CALIBRATED_THERAPIST_NAMING_FLOOR,
            DiarizationCalibration.CALIBRATED_THERAPIST_NAMING_MARGIN,
            DiarizationCalibration.CALIBRATED_MEDIAN_WINDOW_PHRASES,
        );
    }
}
