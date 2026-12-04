import { TiroScribeException } from '@/Exception/TiroScribeException';
import { RecordingTooShortException } from '@/Exception/RecordingTooShortException';

describe('RecordingTooShortException', () => {
    it('is a TiroScribeException', () => {
        const error = new RecordingTooShortException(80_000, 5_000);

        expect(error).toBeInstanceOf(TiroScribeException);
    });

    it('carries the RECORDING_TOO_SHORT code', () => {
        const error = new RecordingTooShortException(80_000, 5_000);

        expect(error.code).toBe('RECORDING_TOO_SHORT');
    });

    it('sets its own class name', () => {
        const error = new RecordingTooShortException(80_000, 5_000);

        expect(error.name).toBe('RecordingTooShortException');
    });

    it('describes requested versus actual samples in the message', () => {
        const error = new RecordingTooShortException(80_000, 5_000);

        expect(error.message).toBe('Recording too short: requested 80000 samples but got 5000');
    });
});
