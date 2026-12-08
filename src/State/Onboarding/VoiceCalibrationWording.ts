import { VoiceCalibrationException } from '@/Exception';
import { VoiceCalibrationIssue } from '@/Exception/VoiceCalibrationIssue';
import type { Localization } from '@/Localization';

/**
 * VoiceCalibrationWording - the onboarding voice step's error wording: the
 * structured rejection issue becomes its own retry invitation, anything else
 * falls back to the generic calibration failure.
 */
export class VoiceCalibrationWording {
    public static getMessageOf(localization: Localization, error: unknown): string {
        const ll = localization.getLL();
        if (!(error instanceof VoiceCalibrationException)) {
            return ll.onboarding.errorVoiceCalibration();
        }

        switch (error.issue) {
            case VoiceCalibrationIssue.SilentSample:
                return ll.onboarding.errorVoiceCalibrationSilent();
            case VoiceCalibrationIssue.SaturatedSample:
                return ll.onboarding.errorVoiceCalibrationSaturated();
            case VoiceCalibrationIssue.SpeechTooShort:
                return ll.onboarding.errorVoiceCalibrationSpeechTooShort();
            case VoiceCalibrationIssue.DegenerateVector:
                return ll.onboarding.errorVoiceCalibrationDegenerate();
        }
    }
}
