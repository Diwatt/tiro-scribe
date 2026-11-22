import { PipelineException } from '@/Exception';
import type { ReservedModels } from '../../ModelLoading/ReservedModels';
import type { ComputeTarget } from './ComputeTarget';

/** The three possible outcomes of a budget request. */
export enum AnswerKind {
    Granted = 'granted',
    Waiting = 'waiting',
    Refused = 'refused',
}

/** Why a request waits: reason values serve the logs only, never a decision. */
export enum WaitReason {
    CooldownPause = 'cooldown-pause',
    MemoryInsufficient = 'memory-insufficient',
    ModelUnavailable = 'model-unavailable',
    ChargingRequired = 'charging-required',
    WaitingForRecording = 'waiting-for-recording',
    BatteryLow = 'battery-low',
    BatteryReservedForRecording = 'battery-reserved-for-recording',
    ThermalSevereOrWorse = 'thermal-severe-or-worse',
    ThermalModerateOrWorse = 'thermal-moderate-or-worse',
    ThermalLightOrWorse = 'thermal-light-or-worse',
    ThermalHeadroomLow = 'thermal-headroom-low',
    PowerSaverActive = 'power-saver-active',
    DrainFailedRetry = 'drain-failed-retry',
}

/** Why a request was refused: reason values serve the logs only, never a decision. */
export enum RefusedReason {
    RecordingInProgress = 'recording-in-progress',
    GentleDuringRecordingDisabled = 'gentle-during-recording-disabled',
}

/**
 * BudgetAnswer - the guichet's answer to one unit request: granted (run on
 * the target with the reserved models), waiting (an until promise built by
 * the budget - cooldown pause, memory) or refused (the loop stops). The
 * worker reads the answer, never a device event.
 */
export class BudgetAnswer {
    private constructor(
        public readonly kind: AnswerKind,
        private readonly target: ComputeTarget | null,
        private readonly models: ReservedModels | null,
        public readonly reason: WaitReason | RefusedReason | null,
        private readonly until: Promise<void> | null,
    ) {}

    public static granted(target: ComputeTarget, models: ReservedModels): BudgetAnswer {
        return new BudgetAnswer(AnswerKind.Granted, target, models, null, null);
    }

    public static waiting(reason: WaitReason, until: Promise<void>): BudgetAnswer {
        return new BudgetAnswer(AnswerKind.Waiting, null, null, reason, until);
    }

    public static refused(reason: RefusedReason): BudgetAnswer {
        return new BudgetAnswer(AnswerKind.Refused, null, null, reason, null);
    }

    public isGranted(): boolean {
        return this.kind === AnswerKind.Granted;
    }

    public isWaiting(): boolean {
        return this.kind === AnswerKind.Waiting;
    }

    public isRefused(): boolean {
        return this.kind === AnswerKind.Refused;
    }

    public getTarget(): ComputeTarget {
        if (this.target == null) {
            throw new PipelineException('BudgetAnswer carries no ComputeTarget outside a granted answer');
        }

        return this.target;
    }

    public getModels(): ReservedModels {
        if (this.models == null) {
            throw new PipelineException('BudgetAnswer carries no ReservedModels outside a granted answer');
        }

        return this.models;
    }

    public getRetryAfter(): Promise<void> {
        if (this.until == null) {
            throw new PipelineException('BudgetAnswer carries no until promise outside a waiting answer');
        }

        return this.until;
    }

    /** The refusal's reason: only a refused answer carries one. */
    public getRefusedReason(): RefusedReason {
        if (this.kind !== AnswerKind.Refused) {
            throw new PipelineException('BudgetAnswer carries no refused reason outside a refused answer');
        }

        return this.reason as RefusedReason;
    }

    /** The wait's reason: only a waiting answer carries one. */
    public getWaitReason(): WaitReason {
        if (this.kind !== AnswerKind.Waiting) {
            throw new PipelineException('BudgetAnswer carries no wait reason outside a waiting answer');
        }

        return this.reason as WaitReason;
    }
}
