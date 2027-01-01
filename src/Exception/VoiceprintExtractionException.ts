/**
 * VoiceprintExtractionException
 * Thrown when voiceprint extraction fails
 */

import { TiroScribeException } from '@/Exception/TiroScribeException';

export class VoiceprintExtractionException extends TiroScribeException {
    public constructor(message: string, originalError?: Error) {
        super(message, 'VOICEPRINT_EXTRACTION_ERROR', originalError);
        this.name = 'VoiceprintExtractionException';
    }
}
