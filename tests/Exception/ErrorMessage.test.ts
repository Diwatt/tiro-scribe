import { ErrorMessage } from '@/Exception';

describe('ErrorMessage', () => {
    it('reads the message of an Error', () => {
        expect(ErrorMessage.describe(new Error('disk full'))).toBe('disk full');
    });

    it('stringifies a thrown value that is not an Error', () => {
        expect(ErrorMessage.describe('timeout')).toBe('timeout');
    });

    it('describes a native rejection object instead of [object Object]', () => {
        expect(ErrorMessage.describe({ code: 'SESSION_STALE', message: 'native session is stale' })).toBe(
            '{"code":"SESSION_STALE","message":"native session is stale"}',
        );
    });

    it('falls back to String for an unserializable thrown value', () => {
        const circular: Record<string, unknown> = {};
        circular.self = circular;

        expect(ErrorMessage.describe(circular)).toBe(String(circular));
    });
});
