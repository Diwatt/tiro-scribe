import type { SpeechErrorCode } from './Value/SpeechErrorCode';

/** Failure of one transcription run, carrying the native code so the caller
 * branches on a value, never on the message. */
export class SpeechException extends Error {
    public constructor(
        message: string,
        public readonly code: SpeechErrorCode,
    ) {
        super(message);
        this.name = 'SpeechException';
    }
}
