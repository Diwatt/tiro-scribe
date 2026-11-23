import { TiroScribeException } from './TiroScribeException';

export class ModelUnavailableException extends TiroScribeException {
    public constructor(
        message: string,
        originalError?: Error,
        /** The capability the exception is about, when the thrower knows it:
         * identifies the unavailable model in logs and diagnostics. */
        public readonly capability: string | null = null,
    ) {
        super(message, 'MODEL_UNAVAILABLE', originalError);
        this.name = 'ModelUnavailableException';
    }
}
