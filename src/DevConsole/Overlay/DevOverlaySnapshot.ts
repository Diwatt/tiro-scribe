import { ActivityPhase, PipelineActivitySnapshot } from '@/Pipeline';
import { StepKey } from '@/Entity';
import type { Pace } from '@/Pipeline/ComputeBudget/Data/Pace';
import { QueueCounts } from './QueueCounts';
import { PhoneReading } from './PhoneReading';

/**
 * DevOverlaySnapshot - one display-ready reading for the dev overlay: the
 * pipeline activity reading, the asr segment count, the phone readings and the
 * queue counters. Every value carries its own formatting, so the pill and the
 * panel only render strings.
 */
export class DevOverlaySnapshot {
    public constructor(
        public readonly activity: PipelineActivitySnapshot,
        public readonly nbAsrSegments: number | null,
        public readonly device: PhoneReading,
        public readonly queue: QueueCounts | null,
    ) {}

    /** The state before the pipeline ran and the pushes answered. */
    public static idle(): DevOverlaySnapshot {
        return new DevOverlaySnapshot(PipelineActivitySnapshot.initial(), null, PhoneReading.unread(), null);
    }

    /** The display unit label: the asr segment progression, the vad stream
     * position or the segmenting index. */
    public getUnitLabel(): string | null {
        const step = this.activity.currentUnit?.step ?? null;
        if (step == null || this.activity.phase === ActivityPhase.Idle) {
            return null;
        }
        if (step === StepKey.Asr && this.nbAsrSegments != null && this.nbAsrSegments > 0) {
            return `Asr ${this.activity.currentUnit?.offset}/${this.nbAsrSegments}`;
        }
        if (step === StepKey.Vad) {
            return `Vad ${Math.round((this.activity.currentUnit?.offset ?? 0) / 1000)}s`;
        }

        return `Segmenting ${this.activity.currentUnit?.offset ?? 0}`;
    }

    public getWaitLabel(): string | null {
        return this.activity.wait?.reason ?? null;
    }

    /** The milliseconds left on the budget's planned wait; null on the charger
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

    public getQueueLabel(): string | null {
        if (this.queue == null) {
            return null;
        }

        return `${this.queue.nbPending}p ${this.queue.nbRunning}r ${this.queue.nbFailed}f`;
    }
}
