/**
 * VoiceCalibrationException
 * Thrown when the quality control rejects a calibration sample: the issue
 * tells the onboarding UI which retry invitation to show.
 */

import { TiroScribeException } from '@/Exception/TiroScribeException';
import { VoiceCalibrationIssue } from './VoiceCalibrationIssue';

export class VoiceCalibrationException extends TiroScribeException {
    public constructor(
        public readonly issue: VoiceCalibrationIssue,
        message: string,
    ) {
        super(message, 'VOICE_CALIBRATION_QUALITY');
        this.name = 'VoiceCalibrationException';
    }
}
