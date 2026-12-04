import type { ReservedModels } from '../../ModelLoading/ReservedModels';
import { PipelineException } from '@/Exception';
import type { ComputeTarget } from './ComputeTarget';
import type { WaitPlan } from './WaitPlan';

/** The three possible outcomes of a job admission request. */
export enum AnswerKind {
    Granted = 'granted',
    Waiting = 'waiting',
    Refused = 'refused',
}

/** Why an admission waits: reason values serve the logs only, never a decision. */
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
    ProcessingFailed = 'processing-failed',
}

/** Why an admission was refused: reason values serve the logs only, never a decision. */
export enum RefusedReason {
    RecordingInProgress = 'recording-in-progress',
    GentleDuringRecordingDisabled = 'gentle-during-recording-disabled',
}

/**
 * JobAdmission - the guichet's decision on one job request: granted (run on
 * the target with the reserved models), waiting (one wait plan carrying the
 * until promise and the overlay's metadata) or refused (the loop stops). The
 * worker reads the admission, never a device event.
 */
export class JobAdmission {
    private constructor(
        public readonly kind: AnswerKind,
        private readonly target: ComputeTarget | null,
        private readonly models: ReservedModels | null,
        public readonly reason: WaitReason | RefusedReason | null,
        private readonly waitPlan: WaitPlan | null,
    ) {}

    public static granted(target: ComputeTarget, models: ReservedModels): JobAdmission {
        return new JobAdmission(AnswerKind.Granted, target, models, null, null);
    }

    public static waiting(plan: WaitPlan): JobAdmission {
        return new JobAdmission(AnswerKind.Waiting, null, null, plan.reason, plan);
    }

    public static refused(reason: RefusedReason): JobAdmission {
        return new JobAdmission(AnswerKind.Refused, null, null, reason, null);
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
            throw new PipelineException('JobAdmission carries no ComputeTarget outside a granted answer');
        }

        return this.target;
    }

    public getModels(): ReservedModels {
        if (this.models == null) {
            throw new PipelineException('JobAdmission carries no ReservedModels outside a granted answer');
        }

        return this.models;
    }

    /** The wait plan of a waiting answer: the only one that carries it. */
    public getWaitPlan(): WaitPlan {
        if (this.waitPlan == null) {
            throw new PipelineException('JobAdmission carries no wait plan outside a waiting answer');
        }

        return this.waitPlan;
    }

    public getRetryAfter(): Promise<void> {
        return this.getWaitPlan().until;
    }

    /** The refusal's reason: only a refused answer carries one. */
    public getRefusedReason(): RefusedReason {
        if (this.kind !== AnswerKind.Refused) {
            throw new PipelineException('JobAdmission carries no refused reason outside a refused answer');
        }

        return this.reason as RefusedReason;
    }
}
