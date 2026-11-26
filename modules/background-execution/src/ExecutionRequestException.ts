export type ExecutionRequestReason = 'refused' | 'timeout' | 'serviceFailed';

/** The typed rejection of a background execution request: the system refused
 * the keep-alive, the service could not enter the foreground, or the request
 * stayed silent past the timeout. */
export class ExecutionRequestException extends Error {
    public constructor(message: string, public readonly reason: ExecutionRequestReason) {
        super(message);
        this.name = 'ExecutionRequestException';
    }
}
