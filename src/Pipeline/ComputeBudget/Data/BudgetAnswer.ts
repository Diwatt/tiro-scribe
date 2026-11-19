import { PipelineException } from '@/Exception';
import type { BorrowedModels } from '../BorrowedModels';
import type { ComputeTarget } from './ComputeTarget';

/** The three possible outcomes of a budget request. */
export enum AnswerKind {
    Granted = 'granted',
    Deferred = 'deferred',
    Refused = 'refused',
}

/** Why a request was deferred: reason values serve the logs only, never a decision. */
export enum DeferredReason {
    DutyCyclePause = 'duty-cycle-pause',
    MemoryInsufficient = 'memory-insufficient',
    ChargingRequired = 'charging-required',
    WaitingForRecording = 'waiting-for-recording',
}

/** Why a request was refused: reason values serve the logs only, never a decision. */
export enum RefusedReason {
    ThermalSevereOrWorse = 'thermal-severe-or-worse',
    ThermalModerateOrWorse = 'thermal-moderate-or-worse',
    ThermalLightOrWorse = 'thermal-light-or-worse',
    ThermalHeadroomStrained = 'thermal-headroom-strained',
    PowerSaverActive = 'power-saver-active',
    RecordingInProgress = 'recording-in-progress',
    GentleDuringRecordingDisabled = 'gentle-during-recording-disabled',
    BatteryLow = 'battery-low',
    BatteryReservedForRecording = 'battery-reserved-for-recording',
}

/**
 * BudgetAnswer - the guichet's answer to one unit request: granted (run on
 * the target with the borrowed models), deferred (an until promise built by
 * the budget - duty-cycle pause, memory) or refused (the loop stops). The
 * worker reads the answer, never a device event.
 */
export class BudgetAnswer {
    private constructor(
        public readonly kind: AnswerKind,
        private readonly _target: ComputeTarget | null,
        private readonly _models: BorrowedModels | null,
        public readonly reason: DeferredReason | RefusedReason | null,
        private readonly _until: Promise<void> | null,
    ) {}

    public static granted(target: ComputeTarget, models: BorrowedModels): BudgetAnswer {
        return new BudgetAnswer(AnswerKind.Granted, target, models, null, null);
    }

    public static deferred(reason: DeferredReason, until: Promise<void>): BudgetAnswer {
        return new BudgetAnswer(AnswerKind.Deferred, null, null, reason, until);
    }

    public static refused(reason: RefusedReason): BudgetAnswer {
        return new BudgetAnswer(AnswerKind.Refused, null, null, reason, null);
    }

    public isGranted(): boolean {
        return this.kind === AnswerKind.Granted;
    }

    public isDeferred(): boolean {
        return this.kind === AnswerKind.Deferred;
    }

    public isRefused(): boolean {
        return this.kind === AnswerKind.Refused;
    }

    public getTarget(): ComputeTarget {
        if (this._target == null) {
            throw new PipelineException('BudgetAnswer carries no ComputeTarget outside a granted answer');
        }

        return this._target;
    }

    public getModels(): BorrowedModels {
        if (this._models == null) {
            throw new PipelineException('BudgetAnswer carries no BorrowedModels outside a granted answer');
        }

        return this._models;
    }

    public getRetryAfter(): Promise<void> {
        if (this._until == null) {
            throw new PipelineException('BudgetAnswer carries no until promise outside a deferred answer');
        }

        return this._until;
    }
}
