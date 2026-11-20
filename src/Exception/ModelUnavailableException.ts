import { TiroScribeException } from './TiroScribeException';

export class ModelUnavailableException extends TiroScribeException {
    public constructor(message: string, originalError?: Error) {
        super(message, 'MODEL_UNAVAILABLE', originalError);
        this.name = 'ModelUnavailableException';
    }
}
