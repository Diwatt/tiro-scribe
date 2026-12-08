/** ErrorMessage - the loggable message of any thrown value, an Error or not. */
export class ErrorMessage {
    public static describe(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}
