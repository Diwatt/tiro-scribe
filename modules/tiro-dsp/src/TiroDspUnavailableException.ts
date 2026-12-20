/** The TiroDsp native module is not part of this build. */
export class TiroDspUnavailableException extends Error {
    public constructor(message: string) {
        super(message);
        this.name = 'TiroDspUnavailableException';
    }
}
