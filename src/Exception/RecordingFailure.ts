/**
 * Recording failure structure
 * Structured failure information for recording operations
 */

import type { RecordingErrorType } from './RecordingErrorType';

export interface RecordingFailure {
    type: RecordingErrorType;
    message: string;
    originalError?: Error;
}
