import { TiroScribeException } from './TiroScribeException';

/**
 * EmbeddingException - Thrown when loading, validating or running the
 * on-device text embedding runtime fails.
 */
export class EmbeddingException extends TiroScribeException {
    public constructor(message: string, originalError?: Error) {
        super(message, 'EMBEDDING_ERROR', originalError);
        this.name = 'EmbeddingException';
    }
}
