import { Container } from '@/Core/Container';
import { Pace } from './Data/Pace';

/**
 * CooldownPause - the duty-cycle arithmetic: the pause after a job is that
 * job's duration times the pace factor (Gentle 1.0 means half of the time
 * active), capped at MAX_PAUSE_MS. Full and Paused never pause.
 */
export class CooldownPause {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;

    public getPauseAfter(pace: Pace, lastJobDurationMs: number): number {
        if (pace === Pace.Gentle) {
            return this.getCappedPauseOf(lastJobDurationMs, CooldownPause.GENTLE_FACTOR);
        }
        if (pace === Pace.Normal) {
            return this.getCappedPauseOf(lastJobDurationMs, CooldownPause.NORMAL_FACTOR);
        }

        return 0;
    }

    private getCappedPauseOf(lastJobDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastJobDurationMs * factor), CooldownPause.MAX_PAUSE_MS);
    }
}

Container.register(CooldownPause, () => new CooldownPause());
