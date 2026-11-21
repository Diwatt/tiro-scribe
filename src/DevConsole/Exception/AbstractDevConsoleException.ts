import { TiroScribeException } from '@/Exception';

/** Base class of every exception thrown by the dev console. */
export abstract class AbstractDevConsoleException extends TiroScribeException {
    public constructor(message: string, code: string, originalError?: Error) {
        super(message, code, originalError);
        this.name = new.target.name;
    }
}
