import { SmokeCheckStatus } from '@/DevConsole/Value/SmokeCheck';
import { SmokeCheckTone } from '@/DevConsole/Screen/SmokeCheckTone';
import { Tone } from '@/theme/Tone';

describe(SmokeCheckTone, () => {
    it('of maps a passed check to the progress tone', () => {
        expect(SmokeCheckTone.of(SmokeCheckStatus.Passed)).toBe(Tone.Progress);
    });

    it('of maps a failed check to the danger tone', () => {
        expect(SmokeCheckTone.of(SmokeCheckStatus.Failed)).toBe(Tone.Danger);
    });

    it('of maps a running check to the pending tone', () => {
        expect(SmokeCheckTone.of(SmokeCheckStatus.Running)).toBe(Tone.Pending);
    });

    it('of maps a pending check to the neutral tone', () => {
        expect(SmokeCheckTone.of(SmokeCheckStatus.Pending)).toBe(Tone.Neutral);
    });
});
