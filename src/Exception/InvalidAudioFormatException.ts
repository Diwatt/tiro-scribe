/**
 * InvalidAudioFormatException
 * Thrown when audio format is invalid or unsupported
 */

import { TiroScribeException } from './TiroScribeException';

export class InvalidAudioFormatException extends TiroScribeException {
    public constructor(message?: string, originalError?: Error) {
        super(message ?? 'Invalid audio format', 'INVALID_AUDIO_FORMAT', originalError);
        this.name = 'InvalidAudioFormatException';
    }
}
