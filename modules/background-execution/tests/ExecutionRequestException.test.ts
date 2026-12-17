import { ExecutionRequestException } from '../src/ExecutionRequestException';

describe('ExecutionRequestException', () => {
    it('carries the message, the name and the reason', () => {
        const exception = new ExecutionRequestException('the system refused', 'refused');

        expect(exception).toBeInstanceOf(Error);
        expect(exception.name).toBe('ExecutionRequestException');
        expect(exception.message).toBe('the system refused');
        expect(exception.reason).toBe('refused');
    });

    it('keeps each reason of the shared vocabulary', () => {
        expect(new ExecutionRequestException('slow', 'timeout').reason).toBe('timeout');
        expect(new ExecutionRequestException('broken', 'serviceFailed').reason).toBe('serviceFailed');
    });
});
