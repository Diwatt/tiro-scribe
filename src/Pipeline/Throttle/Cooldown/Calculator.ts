import { Container } from '@/Core/Container';
import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';
import { Pace } from '../Pace/Value/Pace';
import { Cooldown } from './Value/Cooldown';

/**
 * Calculator - the cooldown arithmetic: duration times a factor, capped. Full
 * and Paused owe nothing, a cold Normal owes nothing, Gentle never drops under
 * its factor; an Unknown reading owes the full factor of the pace.
 */
export class Calculator {
    public static readonly GENTLE_FACTOR = 0.5;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_DURATION_MS = 15000;

    /** The cooldown owed after a job of this duration at this pace and reading. */
    public compute(pace: Pace, lastJobDurationMs: number, state: DeviceState, learnedRatio: number): Cooldown {
        if (state.thermalStatus === ThermalStatus.Unknown) {
            return this.computeFull(pace, lastJobDurationMs);
        }
        const factor = this.getFactorByPaceOf(
            pace,
            this.getGentleFactorOf(learnedRatio),
            this.getNormalFactorOf(state, learnedRatio),
        );

        return new Cooldown(factor, this.getCappedDurationOf(lastJobDurationMs, factor));
    }

    /** The full cooldown of the pace, whatever the reading: the unreadable-state fallback. */
    public computeFull(pace: Pace, lastJobDurationMs: number): Cooldown {
        const factor = this.getFactorByPaceOf(pace, Calculator.GENTLE_FACTOR, Calculator.NORMAL_FACTOR);

        return new Cooldown(factor, this.getCappedDurationOf(lastJobDurationMs, factor));
    }

    private getCappedDurationOf(lastJobDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastJobDurationMs * factor), Calculator.MAX_DURATION_MS);
    }

    /** The single pace dispatch: Full/Paused owe nothing, Gentle takes its
     * factor, everything else rides the normal factor. */
    private getFactorByPaceOf(pace: Pace, gentleFactor: number, normalFactor: number): number {
        if (pace === Pace.Full || pace === Pace.Paused) {
            return 0;
        }
        if (pace === Pace.Gentle) {
            return gentleFactor;
        }

        return normalFactor;
    }

    /** Gentle never drops under its factor, whatever the learned ratio. */
    private getGentleFactorOf(learnedRatio: number): number {
        return Math.max(Calculator.GENTLE_FACTOR, learnedRatio);
    }

    /** Normal rides the learned ratio - except a cold device, which owes nothing. */
    private getNormalFactorOf(state: DeviceState, learnedRatio: number): number {
        if (state.isCold()) {
            return 0;
        }

        return learnedRatio;
    }
}

Container.register(Calculator, () => new Calculator());
