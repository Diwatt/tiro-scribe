import { TiroScribeException } from './TiroScribeException';

export class InsufficientMemoryException extends TiroScribeException {
    public constructor(message: string, originalError?: Error) {
        super(message, 'INSUFFICIENT_MEMORY', originalError);
        this.name = 'InsufficientMemoryException';
    }
}
