import { TiroScribeException } from './TiroScribeException';

export class InvalidMemorableLabelException extends TiroScribeException {
    public constructor(label: string, maxLength: number) {
        super(
            `The memorable label is longer than ${maxLength} characters: ${label.length}`,
            'INVALID_MEMORABLE_LABEL',
            undefined,
            { length: label.length, maxLength },
        );
        this.name = 'InvalidMemorableLabelException';
    }
}
