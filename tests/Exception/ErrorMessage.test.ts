import { ErrorMessage } from '@/Exception';

describe('ErrorMessage', () => {
    it('reads the message of an Error', () => {
        expect(ErrorMessage.describe(new Error('disk full'))).toBe('disk full');
    });

    it('stringifies a thrown value that is not an Error', () => {
        expect(ErrorMessage.describe('timeout')).toBe('timeout');
    });
});
