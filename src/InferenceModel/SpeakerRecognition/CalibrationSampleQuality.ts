import { AudioFormat } from '@/Core/AudioFormat';
import { VoiceCalibrationIssue } from '@/Exception';
import { ReferenceDistance } from './ReferenceDistance';

/**
 * CalibrationSampleQuality - the measured quality of one calibration sample,
 * read straight from the decoded PCM (no model, no VAD): how much of it
 * carries speech-level energy and how much of it clips. The blocking issue
 * decides whether the sample may become a biocode - the first finding wins,
 * in the order the therapist can act on them (nothing heard, then clipping,
 * then too little speech). Thresholds are display-of-record values, to be
 * calibrated on device.
 */
export class CalibrationSampleQuality {
    /** Analysis windows of 30 ms (the pipeline's own time scale). */
    public static readonly WINDOW_MS = 30;
    /** A close-range window at or above this RMS (about -44 dBFS) counts as speech: above
     * a room's noise floor (the podcast fixture floors around 0.002 while its
     * speech windows sit between 0.007 and 0.015), still far below a phone
     * mic speaking at close range (0.1+). Calibrated on 30/11 from the
     * podcast_16k.wav measurements (the 0.02 first guess rejected a real
     * room-level capture as speech_too_short). */
    public static readonly SPEECH_RMS_ABOVE = 0.006;
    /** The far-range speech floor: a capture across the room lands around
     * 0.002-0.005 RMS, a third of the close-range floor. Calibrated on device
     * 04/12 from the onboarding-far capture (900 voiced ms at the close floor,
     * 4200 ms at this one). */
    public static readonly FAR_SPEECH_RMS_ABOVE = 0.002;
    /** The voiced time a usable calibration sample must carry. */
    public static readonly MIN_SPEECH_MS = 2000;
    /** A sample at or beyond this magnitude is clipping (int16 plateau). */
    public static readonly SATURATION_LEVEL = 0.99;
    /** The clipped-sample ratio a usable sample stays under. */
    public static readonly SATURATION_RATIO_MAX = 0.02;

    public constructor(
        public readonly nbWindows: number,
        public readonly voicedMs: number,
        public readonly saturationRatio: number,
    ) {}

    public static of(
        pcm: Float32Array,
        distance: ReferenceDistance = ReferenceDistance.Close,
    ): CalibrationSampleQuality {
        const windowSamples = AudioFormat.SAMPLES_PER_MS * CalibrationSampleQuality.WINDOW_MS;
        const speechRmsAbove = CalibrationSampleQuality.getSpeechRmsFloorOf(distance);
        const nbWindows = Math.floor(pcm.length / windowSamples);
        let nbVoicedWindows = 0;
        let nbSaturatedSamples = 0;
        for (let offset = 0; offset + windowSamples <= pcm.length; offset += windowSamples) {
            if (CalibrationSampleQuality.isVoicedWindow(pcm, offset, windowSamples, speechRmsAbove)) {
                nbVoicedWindows = nbVoicedWindows + 1;
            }
        }
        for (const sample of pcm) {
            if (Math.abs(sample) >= CalibrationSampleQuality.SATURATION_LEVEL) {
                nbSaturatedSamples = nbSaturatedSamples + 1;
            }
        }

        return new CalibrationSampleQuality(
            nbWindows,
            nbVoicedWindows * CalibrationSampleQuality.WINDOW_MS,
            pcm.length === 0 ? 0 : nbSaturatedSamples / pcm.length,
        );
    }

    /** The speech floor a capture must clear: the far range reads a third of
     * the close-range RMS for the same voice. */
    public static getSpeechRmsFloorOf(distance: ReferenceDistance): number {
        return distance === ReferenceDistance.Far
            ? CalibrationSampleQuality.FAR_SPEECH_RMS_ABOVE
            : CalibrationSampleQuality.SPEECH_RMS_ABOVE;
    }

    /** The first reason to reject the sample, null when the sample is usable. */
    public getBlockingIssue(): VoiceCalibrationIssue | null {
        if (this.nbWindows === 0 || this.voicedMs === 0) {
            return VoiceCalibrationIssue.SilentSample;
        }
        if (this.saturationRatio > CalibrationSampleQuality.SATURATION_RATIO_MAX) {
            return VoiceCalibrationIssue.SaturatedSample;
        }
        if (this.voicedMs < CalibrationSampleQuality.MIN_SPEECH_MS) {
            return VoiceCalibrationIssue.SpeechTooShort;
        }

        return null;
    }

    private static isVoicedWindow(
        pcm: Float32Array,
        offset: number,
        windowSamples: number,
        speechRmsAbove: number,
    ): boolean {
        let sumOfSquares = 0;
        for (let index = offset; index < offset + windowSamples; index = index + 1) {
            sumOfSquares = sumOfSquares + pcm[index] * pcm[index];
        }

        return Math.sqrt(sumOfSquares / windowSamples) >= speechRmsAbove;
    }
}
