import { type Observable, observable } from '@legendapp/state';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceStatusModule } from 'device-status';
import * as Battery from 'expo-battery';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { QueueItemStatus, StepKey } from '@/Entity';
import { PipelineActivity, ThermalStatusMapper } from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { DevOverlayReading } from './DevOverlayReading';
import { LivePhoneStatus } from './LivePhoneStatus';
import { PhoneReading } from './PhoneReading';
import { QueueOccupancy } from './QueueOccupancy';
import { ErrorMessage } from '@/Exception';

/** Where the floating dev-console button sits, in window points. */
export interface LauncherPosition {
    readonly x: number;
    readonly y: number;
}

/**
 * DevOverlayState - adapts the pipeline activity's subscribe/getReading to a
 * Legend-State observable for the overlay, and completes it with the phone's
 * existing push signals (battery state and level events, thermal level
 * events) plus the queue counters read from the repository. The memory has no
 * push signal: it stays the reading the throttle made at its last per-job read,
 * labeled as such. The overlay polls nothing native.
 */
export class DevOverlayState {
    private static readonly QUEUE_READ_MIN_INTERVAL_MS = 1000;
    private static readonly STORAGE_KEY = 'dev-overlay-enabled';
    private static readonly LAUNCHER_POSITION_STORAGE_KEY = 'dev-overlay-launcher-position';

    public readonly overlay$: Observable<DevOverlayReading> = observable(DevOverlayReading.idle());
    public readonly isEnabled$: Observable<boolean> = observable(false);
    public readonly launcherPosition$: Observable<LauncherPosition | null> = observable(null);

    private lastQueueReadAtMs = 0;
    private liveSignals$ = observable(LivePhoneStatus.unread());
    private queue: QueueOccupancy | null = null;

    public constructor(
        private readonly activity: PipelineActivity,
        // SAFETY: lazy repository providers: the overlay mounts before the
        // unlock, the repositories only exist once the database opened
        private readonly queueItemRepositoryProvider: () => QueueItemRepository,
        private readonly asrSegmentRepositoryProvider: () => AsrSegmentRepository,
        private readonly logger: AppLogger,
    ) {
        this.activity.subscribe(() => void this.refresh());
        this.restoreEnabled();
        this.restoreLauncherPosition();
        this.watchBattery();
        this.watchThermalLevel();
        void this.seedLiveSignals();
    }

    /** The dev-console switch: the choice persists across launches. */
    public setEnabled(isEnabled: boolean): void {
        this.isEnabled$.set(isEnabled);
        void AsyncStorage.setItem(DevOverlayState.STORAGE_KEY, isEnabled ? '1' : '0').catch(() => undefined);
    }

    /** Drags the floating launcher button, clamped inside the window. */
    public moveLauncherTo(x: number, y: number, size: number, windowWidth: number, windowHeight: number): void {
        this.launcherPosition$.set(DevOverlayState.clampLauncherPosition(x, y, size, windowWidth, windowHeight));
    }

    /** Persists the dragged launcher position across launches. */
    public persistLauncherPosition(): void {
        const position = this.launcherPosition$.get();
        if (position !== null) {
            void AsyncStorage.setItem(DevOverlayState.LAUNCHER_POSITION_STORAGE_KEY, JSON.stringify(position)).catch(() => undefined);
        }
    }

    /** Keeps a square launcher of the given size fully inside the window. */
    public static clampLauncherPosition(
        x: number,
        y: number,
        size: number,
        windowWidth: number,
        windowHeight: number,
    ): LauncherPosition {
        const maxX = Math.max(0, windowWidth - size);
        const maxY = Math.max(0, windowHeight - size);

        return { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(0, y), maxY) };
    }

    private async count(status: QueueItemStatus): Promise<number> {
        const items = await this.queueItemRepositoryProvider().find({ status });

        return items.length;
    }

    private async countAsrSegments(encounterId: string): Promise<number | null> {
        try {
            return await this.asrSegmentRepositoryProvider().countForEncounter(encounterId);
        } catch {
            return null;
        }
    }

    /** The counters refresh at most once a second: the pipeline notifies per
     * write and the panel needs no more. */
    private async getQueueCounts(): Promise<QueueOccupancy | null> {
        const nowMs = Date.now();
        if (this.queue != null && nowMs - this.lastQueueReadAtMs < DevOverlayState.QUEUE_READ_MIN_INTERVAL_MS) {
            return this.queue;
        }
        try {
            const [nbPending, nbRunning, nbFailed] = await Promise.all([
                this.count(QueueItemStatus.Pending),
                this.count(QueueItemStatus.Running),
                this.count(QueueItemStatus.Failed),
            ]);
            const counts = new QueueOccupancy(nbPending, nbRunning, nbFailed);
            this.queue = counts;
            this.lastQueueReadAtMs = nowMs;

            return counts;
        } catch (error: unknown) {
            // the database opens at the unlock: the overlay renders before it and reads nothing yet
            this.logger.debug('[DevOverlayState] queue counters unavailable', {
                message: ErrorMessage.describe(error),
            });

            return this.queue;
        }
    }

    private async refresh(): Promise<void> {
        const activityReading = this.activity.getReading();
        const currentStepJob = activityReading.currentStepJob;
        const queue = await this.getQueueCounts();
        const nbAsrSegments =
            currentStepJob == null || currentStepJob.step !== StepKey.Asr
                ? null
                : await this.countAsrSegments(currentStepJob.encounterId);

        const reading = new DevOverlayReading(
            activityReading,
            nbAsrSegments,
            PhoneReading.fromDeviceState(activityReading.lastDeviceState).setLive(this.liveSignals$.get()),
            queue,
        );
        this.overlay$.set(reading);
    }

    private restoreLauncherPosition(): void {
        void AsyncStorage.getItem(DevOverlayState.LAUNCHER_POSITION_STORAGE_KEY)
            .then((stored) => {
                if (stored === null) {
                    return;
                }
                const parsed = JSON.parse(stored) as { x?: unknown; y?: unknown };
                if (
                    typeof parsed.x === 'number' &&
                    Number.isFinite(parsed.x) &&
                    typeof parsed.y === 'number' &&
                    Number.isFinite(parsed.y)
                ) {
                    this.launcherPosition$.set({ x: parsed.x, y: parsed.y });
                }
            })
            .catch(() => undefined);
    }

    private restoreEnabled(): void {
        void AsyncStorage.getItem(DevOverlayState.STORAGE_KEY)
            .then((stored) => {
                this.isEnabled$.set(stored === '1');
            })
            .catch(() => undefined);
    }

    /** One-shot seed of the push sources that only emit on change: the pill
     * shows the real battery and thermal from launch on. */
    private async seedLiveSignals(): Promise<void> {
        const [powerState, rawBatteryLevel, thermalReading] = await Promise.all([
            Battery.getPowerStateAsync().catch(() => null),
            Battery.getBatteryLevelAsync().catch(() => null),
            DeviceStatusModule.getSnapshot().catch(() => null),
        ]);
        if (powerState != null) {
            this.liveSignals$.set(
                this.liveSignals$.get().clone().setIsCharging(DevOverlayState.isCharging(powerState.batteryState)),
            );
        }
        if (rawBatteryLevel != null) {
            this.liveSignals$.set(this.liveSignals$.get().clone().setBatteryLevel(DevOverlayState.getBatteryLevel(rawBatteryLevel)));
        }
        if (thermalReading != null) {
            this.liveSignals$.set(
                this.liveSignals$.get().clone().setThermal(ThermalStatusMapper.toThermalStatus(thermalReading.level), thermalReading.headroom),
            );
        }
        void this.refresh();
    }

    private watchBattery(): void {
        try {
            Battery.addBatteryStateListener(({ batteryState }) => {
                const next = this.liveSignals$.get().clone().setIsCharging(DevOverlayState.isCharging(batteryState));
                this.liveSignals$.set(next);
                void this.refresh();
            });
            Battery.addBatteryLevelListener(({ batteryLevel }) => {
                const next = this.liveSignals$.get().clone().setBatteryLevel(batteryLevel);
                this.liveSignals$.set(next);
                void this.refresh();
            });
        } catch {
            // the battery listeners are unavailable (Expo Go): the processing-time readings carry the panel
        }
    }

    private watchThermalLevel(): void {
        void DeviceStatusModule.onLevelChanged((status) => {
            const next = this.liveSignals$.get().clone().setThermal(ThermalStatusMapper.toThermalStatus(status.level), status.headroom);
            this.liveSignals$.set(next);
            void this.refresh();
        }).catch(() => {
            // the module is unavailable: the processing-time readings carry the panel
        });
    }

    /** expo-battery Battery.getBatteryLevelAsync returns the level between 0
     * and 1 and -1 when unknown; null keeps the unknown reading non-blocking. */
    private static getBatteryLevel(rawLevel: number): number | null {
        return rawLevel < 0 ? null : rawLevel;
    }

    private static isCharging(batteryState: Battery.BatteryState): boolean {
        return batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    }
}

Container.register(
    DevOverlayState,
    () =>
        new DevOverlayState(
            Container.get(PipelineActivity),
            () => Container.get(QueueItemRepository),
            () => Container.get(AsrSegmentRepository),
            Container.get(AppLogger),
        ),
);
