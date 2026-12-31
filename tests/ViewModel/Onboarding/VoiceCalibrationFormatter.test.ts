/**
 * VoiceCalibrationFormatter tests: each structured rejection issue becomes its
 * own localized retry invitation, anything else falls back to the generic
 * calibration failure.
 */

import { VoiceCalibrationException } from '@/Exception';
import { VoiceCalibrationIssue } from '@/Exception/VoiceCalibrationIssue';
import { Localization } from '@/Localization';
import { VoiceCalibrationFormatter } from '@/ViewModel/Onboarding/VoiceCalibrationFormatter';

const localization = new Localization();
const localized = (label: (translation: ReturnType<Localization['getLL']>) => string): string => label(localization.getLL());

describe('VoiceCalibrationFormatter', () => {
    it('maps a silent sample to its own invitation', () => {
        const message = VoiceCalibrationFormatter.getMessage(
            localization,
            new VoiceCalibrationException(VoiceCalibrationIssue.SilentSample, 'rejected'),
        );

        expect(message).toBe(localized((ll) => ll.onboarding.errorVoiceCalibrationSilent()));
    });

    it('maps a saturated sample to its own invitation', () => {
        const message = VoiceCalibrationFormatter.getMessage(
            localization,
            new VoiceCalibrationException(VoiceCalibrationIssue.SaturatedSample, 'rejected'),
        );

        expect(message).toBe(localized((ll) => ll.onboarding.errorVoiceCalibrationSaturated()));
    });

    it('maps too little speech to its own invitation', () => {
        const message = VoiceCalibrationFormatter.getMessage(
            localization,
            new VoiceCalibrationException(VoiceCalibrationIssue.SpeechTooShort, 'rejected'),
        );

        expect(message).toBe(localized((ll) => ll.onboarding.errorVoiceCalibrationSpeechTooShort()));
    });

    it('maps a degenerate embedding to its own invitation', () => {
        const message = VoiceCalibrationFormatter.getMessage(
            localization,
            new VoiceCalibrationException(VoiceCalibrationIssue.DegenerateVector, 'rejected'),
        );

        expect(message).toBe(localized((ll) => ll.onboarding.errorVoiceCalibrationDegenerate()));
    });

    it('falls back to the generic failure for any other error', () => {
        const message = VoiceCalibrationFormatter.getMessage(localization, new Error('microphone unavailable'));

        expect(message).toBe(localized((ll) => ll.onboarding.errorVoiceCalibration()));
    });
});
