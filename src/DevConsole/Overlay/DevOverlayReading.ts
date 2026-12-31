import { StepKey } from '@/Entity';
import { ActivityPhase, PipelineActivityReading, WaitReason } from '@/Pipeline';
import { PhoneReading } from './PhoneReading';
import type { QueueOccupancy } from './QueueOccupancy';

/**
 * DevOverlayReading - one display-ready reading for the dev overlay: the
 * pipeline activity reading, the asr segment count, the phone readings and
 * the queue counters. Every value carries its own formatting, so the pill
 * and the panel only render strings. The job and wait labels read like a
 * sentence: what is running (and since when), what the pipeline waits for
 * (and how long), what the last job cost.
 */
export class DevOverlayReading {
    public constructor(
        public readonly activity: PipelineActivityReading,
        public readonly nbAsrSegments: number | null,
        public readonly device: PhoneReading,
        public readonly queue: QueueOccupancy | null,
    ) {}

    /** The state before the pipeline ran and the pushes answered. */
    public static idle(): DevOverlayReading {
        return new DevOverlayReading(PipelineActivityReading.initial(), null, PhoneReading.unread(), null);
    }

    /** The running job and its elapsed time: the asr segment count, the vad
     * stream position, the attribution pass - every step names itself, the
     * fallback names the raw step rather than a lying neighbour. */
    public getJobLabel(nowMs: number): string | null {
        const job = this.activity.currentStepJob;
        if (job == null || this.activity.phase === ActivityPhase.Idle) {
            return null;
        }
        const elapsed = DevOverlayReading.getElapsedLabel(job.startedAtMs, nowMs);
        if (job.step === StepKey.Asr) {
            const transcribed = this.nbAsrSegments == null ? '' : ` ${this.nbAsrSegments} transcribed ·`;

            return `Asr ·${transcribed} ${elapsed}`;
        }
        if (job.step === StepKey.Vad) {
            return `Vad · ${Math.round(job.offset / 1000)}s of stream · ${elapsed}`;
        }
        if (job.step === StepKey.SpeakerAttribution) {
            return `Speaker attribution · ${elapsed}`;
        }
        if (job.step === StepKey.AsrSegmentPlanning) {
            return `Segmenting · ${elapsed}`;
        }

        return `${job.step} · ${elapsed}`;
    }

    /** Why the pipeline holds: the human reason and the seconds left before
     * the retry - null when nothing waits. */
    public getWaitingLabel(nowMs: number): string | null {
        const wait = this.activity.wait;
        if (wait == null) {
            return null;
        }
        const remainingMs = this.getCooldownRemainingMs(nowMs);
        const remainingLabel = remainingMs == null ? '' : ` · ${Math.ceil(remainingMs / 1000)}s left`;

        return `${DevOverlayReading.getWaitReasonLabel(wait.reason)}${remainingLabel}`;
    }

    /** The last job the pipeline ran to its end: the step, its cost in
     * seconds and whether it succeeded. */
    public getLastJobLabel(): string | null {
        const lastJob = this.activity.lastJob;
        if (lastJob == null) {
            return null;
        }

        return `${lastJob.step} ${(lastJob.durationMs / 1000).toFixed(1)}s ${lastJob.succeeded ? 'ok' : 'failed'}`;
    }

    /** The milliseconds left on the throttle's planned wait; null on the charger
     * wait (it resolves on the battery event) and outside a wait. */
    public getCooldownRemainingMs(nowMs: number): number | null {
        const wait = this.activity.wait;
        if (wait?.startedAtMs == null || wait.totalMs == null) {
            return null;
        }

        return Math.max(0, wait.totalMs - (nowMs - wait.startedAtMs));
    }

    public getBatteryLabel(): string {
        if (this.device.batteryLevel == null) {
            return this.device.isCharging ? 'on charge' : '? %';
        }

        return `${Math.round(this.device.batteryLevel * 100)}%${this.device.isCharging ? ' ⚡' : ''}`;
    }

    public getThermalLabel(): string {
        return this.device.thermalStatus ?? 'unknown';
    }

    public getPaceLabel(): string | null {
        return this.activity.pace ?? null;
    }

    public getMemoryLabel(): string | null {
        if (this.device.memory == null) {
            return null;
        }
        const availableMb = Math.round(this.device.memory.availableBytes / 1_048_576);

        return this.device.memoryIsFromLastProcessing ? `${availableMb} MB (last processing)` : `${availableMb} MB`;
    }

    public getPhaseLabel(): string {
        return this.activity.phase;
    }

    /** The per-status counters read like words, not initials. */
    public getQueueLabel(): string | null {
        if (this.queue == null) {
            return null;
        }

        return `running ${this.queue.nbRunning} · pending ${this.queue.nbPending} · failed ${this.queue.nbFailed}`;
    }

    private static getElapsedLabel(startedAtMs: number, nowMs: number): string {
        return DevOverlayReading.getMinutesSecondsLabel(Math.max(0, Math.floor((nowMs - startedAtMs) / 1000)));
    }

    private static getMinutesSecondsLabel(totalSeconds: number): string {
        return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
    }

    private static getWaitReasonLabel(reason: WaitReason): string {
        switch (reason) {
            case WaitReason.CooldownPause:
                return 'duty-cycle cooldown';
            case WaitReason.MemoryInsufficient:
                return 'memory low';
            case WaitReason.ModelUnavailable:
                return 'model unavailable';
            case WaitReason.ChargingRequired:
                return 'waiting for charger';
            case WaitReason.WaitingForRecording:
                return 'waiting for recording';
            case WaitReason.BatteryLow:
                return 'battery low';
            case WaitReason.BatteryReservedForRecording:
                return 'battery saved for recording';
            case WaitReason.ThermalSevereOrWorse:
                return 'thermal severe';
            case WaitReason.ThermalModerateOrWorse:
                return 'thermal moderate';
            case WaitReason.ThermalLightOrWorse:
                return 'thermal light';
            case WaitReason.ThermalHeadroomLow:
                return 'thermal headroom low';
            case WaitReason.PowerSaverActive:
                return 'power saver on';
            case WaitReason.ProcessingFailed:
                return 'retry after failure';
            default:
                return reason;
        }
    }
}
