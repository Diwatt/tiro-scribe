/**
 * InvalidDimensionException
 * Thrown when dimension values are invalid
 */

import { TiroScribeException } from './TiroScribeException';

export class InvalidDimensionException extends TiroScribeException {
    public constructor(message?: string) {
        super(message ?? 'Invalid dimension', 'INVALID_DIMENSION');
        this.name = 'InvalidDimensionException';
    }
}
