/** Timer - the promise counterpart of setTimeout for awaited pauses. */
export class Timer {
    /** Resolves after the given milliseconds. */
    public static sleep(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}
