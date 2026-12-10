/**
 * LlmException - Thrown when loading, prefilling or generating with the
 * on-device LLM runtime fails.
 */

import { TiroScribeException } from './TiroScribeException';

export class LlmException extends TiroScribeException {
    public constructor(message: string, originalError?: Error) {
        super(message, 'LLM_ERROR', originalError);
        this.name = 'LlmException';
    }
}
