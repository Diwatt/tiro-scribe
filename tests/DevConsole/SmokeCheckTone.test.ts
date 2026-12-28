import { SmokeCheckStatus } from '@/DevConsole/Value/SmokeCheck';
import { SmokeCheckTone } from '@/DevConsole/Screen/SmokeCheckTone';
import { Tone } from '@/theme/Tone';

describe(SmokeCheckTone, () => {
    it('getTone maps a passed check to the progress tone', () => {
        expect(SmokeCheckTone.getTone(SmokeCheckStatus.Passed)).toBe(Tone.Progress);
    });

    it('getTone maps a failed check to the danger tone', () => {
        expect(SmokeCheckTone.getTone(SmokeCheckStatus.Failed)).toBe(Tone.Danger);
    });

    it('getTone maps a running check to the pending tone', () => {
        expect(SmokeCheckTone.getTone(SmokeCheckStatus.Running)).toBe(Tone.Pending);
    });

    it('getTone maps a pending check to the neutral tone', () => {
        expect(SmokeCheckTone.getTone(SmokeCheckStatus.Pending)).toBe(Tone.Neutral);
    });
});
