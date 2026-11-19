import type { DeviceState } from '../DeviceState/DeviceState';
import { ThermalStatus } from '../DeviceState/ThermalStatus';
import { RefusedReason } from './Data/BudgetAnswer';
import { Pace } from './Data/Pace';
import type { PaceSettings } from './Data/PaceSettings';
import { PaceChoice } from './Data/PaceChoice';

/**
 * PaceRules - the decision table from the phone signals to a duty-cycle
 * pacing (docs/plan-pipeline-live-differe.md § 4). Outside a recording the
 * thermal level sets the base pacing; during a recording only Gentle (opt-in,
 * measured activation criterion) or a pause is allowed. A thermal headroom
 * rising past the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the
 * SEVERE threshold) or an active power saver downgrades one level before the
 * next level is crossed. The now mode ignores the budget but still respects
 * Severe-or-worse and the recording priority. The pause factors are tuned by
 * the device proof protocol, not by hand.
 */
export class PaceRules {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.35;

    public constructor(private readonly preferences: PaceSettings) {}

    /** The single pace decision with its refusal reason: the budget reads
     * the choice and never re-derives a refusal. */
    public choosePace(state: DeviceState): PaceChoice {
        const pacing = this.getPacingOf(state);
        if (pacing !== Pace.Paused) {
            return PaceChoice.create(pacing, null);
        }

        return PaceChoice.create(pacing, this.getRefusalReasonOf(state));
    }

    /** The refusal reason of a Paused pacing; a non-paused pacing carries
     * no reason. */
    private getRefusalReasonOf(state: DeviceState): RefusedReason {
        if (state.isThermalSevereOrWorse()) {
            return RefusedReason.ThermalSevereOrWorse;
        }
        if (state.isRecordingInProgress) {
            return state.isThermalLightOrWorse()
                ? RefusedReason.ThermalLightOrWorse
                : RefusedReason.GentleDuringRecordingDisabled;
        }

        return RefusedReason.ThermalModerateOrWorse;
    }

    private getPacingOf(state: DeviceState): Pace {
        if (state.isThermalSevereOrWorse()) {
            return Pace.Paused;
        }
        if (state.isRecordingInProgress) {
            return this.getRecordingPacingOf(state);
        }

        return this.getDutyPacingOf(state);
    }

    /** Duty cycle: the pause after a unit is that unit's duration times the
     * pacing factor (Gentle 1.0 means half of the time active), capped at
     * MAX_PAUSE_MS. Full and Paused never wait (the scheduler stops the queue
     * before asking a Paused pause). */
    public getPauseAfter(pacing: Pace, lastUnitDurationMs: number): number {
        if (pacing === Pace.Gentle) {
            return this.getCappedPauseOf(lastUnitDurationMs, PaceRules.GENTLE_FACTOR);
        }
        if (pacing === Pace.Normal) {
            return this.getCappedPauseOf(lastUnitDurationMs, PaceRules.NORMAL_FACTOR);
        }

        return 0;
    }

    private getCappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), PaceRules.MAX_PAUSE_MS);
    }

    private getRecordingPacingOf(state: DeviceState): Pace {
        if (state.isThermalLightOrWorse()) {
            return Pace.Paused;
        }
        if (!this.preferences.isGentleDuringRecordingEnabled) {
            return Pace.Paused;
        }

        return this.getDowngradedPacingOf(state, Pace.Gentle);
    }

    private getDutyPacingOf(state: DeviceState): Pace {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.getDowngradedPacingOf(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            return this.getDowngradedPacingOf(state, Pace.Gentle);
        }

        return Pace.Paused;
    }

    /** One level down (Normal -> Gentle -> Paused) when the headroom rises
     * past the downgrade threshold or the power saver is on: slow before the
     * next level is crossed. */
    private getDowngradedPacingOf(state: DeviceState, pacing: Pace): Pace {
        const isHeadroomStrained = state.hasThermalHeadroomAbove(PaceRules.HEADROOM_DOWNGRADE_THRESHOLD);
        const isStrained = isHeadroomStrained || state.isPowerSaverActive;
        if (!isStrained) {
            return pacing;
        }
        if (pacing === Pace.Normal) {
            return Pace.Gentle;
        }

        return Pace.Paused;
    }
}
