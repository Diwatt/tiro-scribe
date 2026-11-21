import { Container } from '@/Core/Container';
import { Pace } from './Data/Pace';

/**
 * CooldownPause - the duty-cycle arithmetic: the pause after a unit is that
 * unit's duration times the pace factor (Gentle 1.0 means half of the time
 * active), capped at MAX_PAUSE_MS. Full and Paused never pause.
 */
export class CooldownPause {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;

    public getPauseAfter(pace: Pace, lastUnitDurationMs: number): number {
        if (pace === Pace.Gentle) {
            return this.getCappedPauseOf(lastUnitDurationMs, CooldownPause.GENTLE_FACTOR);
        }
        if (pace === Pace.Normal) {
            return this.getCappedPauseOf(lastUnitDurationMs, CooldownPause.NORMAL_FACTOR);
        }

        return 0;
    }

    private getCappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), CooldownPause.MAX_PAUSE_MS);
    }
}

Container.register(CooldownPause, () => new CooldownPause());
