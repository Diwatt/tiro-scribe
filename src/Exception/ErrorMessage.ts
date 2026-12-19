/** ErrorMessage - the loggable message of any thrown value, an Error or not.
 * Native JSI rejections arrive as plain objects: they are JSON-described so
 * a code/message pair never collapses into "[object Object]". */
export class ErrorMessage {
    public static describe(error: unknown): string {
        if (error instanceof Error) {
            return error.message;
        }
        if (typeof error === 'string') {
            return error;
        }
        try {
            return JSON.stringify(error) ?? String(error);
        } catch {
            return String(error);
        }
    }
}
