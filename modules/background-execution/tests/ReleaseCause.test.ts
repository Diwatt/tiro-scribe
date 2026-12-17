import { ReleaseCause } from '../src/ReleaseCause';

describe('ReleaseCause', () => {
    it('carries the wire values of the shared contract', () => {
        expect(ReleaseCause.ReleasedByApp).toBe('released_by_app');
        expect(ReleaseCause.ReleasedBySystem).toBe('released_by_system');
    });
});
