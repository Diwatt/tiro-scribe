import { SmokeCheckStatus } from '@/DevConsole/Value/SmokeCheck';
import { SmokeCheckTone } from '@/DevConsole/Screen/SmokeCheckTone';
import { Tone } from '@/theme/Tone';

describe(SmokeCheckTone, () => {
    it('getToneOf maps a passed check to the progress tone', () => {
        expect(SmokeCheckTone.getToneOf(SmokeCheckStatus.Passed)).toBe(Tone.Progress);
    });

    it('getToneOf maps a failed check to the danger tone', () => {
        expect(SmokeCheckTone.getToneOf(SmokeCheckStatus.Failed)).toBe(Tone.Danger);
    });

    it('getToneOf maps a running check to the pending tone', () => {
        expect(SmokeCheckTone.getToneOf(SmokeCheckStatus.Running)).toBe(Tone.Pending);
    });

    it('getToneOf maps a pending check to the neutral tone', () => {
        expect(SmokeCheckTone.getToneOf(SmokeCheckStatus.Pending)).toBe(Tone.Neutral);
    });
});
