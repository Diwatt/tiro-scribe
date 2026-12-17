import { Tone } from '@/theme/Tone';
import { SmokeCheckStatus } from '../Value/SmokeCheck';

/** Semantic tone of a smoke check status: passed in mint, failed in danger, running in sky. */
export class SmokeCheckTone {
    public static getToneOf(status: SmokeCheckStatus): Tone {
        switch (status) {
            case SmokeCheckStatus.Passed:
                return Tone.Progress;
            case SmokeCheckStatus.Failed:
                return Tone.Danger;
            case SmokeCheckStatus.Running:
                return Tone.Pending;
            default:
                return Tone.Neutral;
        }
    }
}
