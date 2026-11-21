import { CooldownPause, Pace } from '@/Pipeline';

describe('CooldownPause', () => {
    const dutyPause = new CooldownPause();

    it('pauses gentle for the full duration of the last unit', () => {
        expect(dutyPause.getPauseAfter(Pace.Gentle, 20000)).toBe(20000);
    });

    it('pauses normal for a tenth of the last unit', () => {
        expect(dutyPause.getPauseAfter(Pace.Normal, 20000)).toBe(2000);
    });

    it('caps the pause at MAX_PAUSE_MS', () => {
        expect(dutyPause.getPauseAfter(Pace.Gentle, 60000)).toBe(CooldownPause.MAX_PAUSE_MS);
    });

    it('never waits on full', () => {
        expect(dutyPause.getPauseAfter(Pace.Full, 20000)).toBe(0);
    });

    it('never waits on paused', () => {
        expect(dutyPause.getPauseAfter(Pace.Paused, 20000)).toBe(0);
    });
});
