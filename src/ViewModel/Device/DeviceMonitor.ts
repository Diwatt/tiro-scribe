import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import * as Battery from 'expo-battery';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { PipelineLifecycle, SystemDeviceStateReader } from '@/Pipeline';
import { DiskSpaceReader } from '@/Service/DiskSpaceReader';
import type { DiskSpaceAvailability } from './DiskSpaceAvailability';

/**
 * DeviceMonitor - what the screens know of the device right now: the free
 * space left and whether it is plugged in, read at start, on the battery
 * events and after every processing pass; each keeps its last honest value
 * when the platform cannot answer.
 */
export class DeviceMonitor implements DiskSpaceAvailability {
    /** The free space left on the device; null while the platform cannot answer. */
    public readonly availableDiskBytes$: Observable<number | null>;
    /** Whether the device is plugged in; seeds the waiting tile's honest label. */
    public readonly isCharging$: Observable<boolean> = observable(false);

    public constructor(
        private readonly logger: AppLogger,
        private readonly diskSpace: DiskSpaceReader,
        private readonly deviceStateReader: SystemDeviceStateReader,
        pipelineLifecycle: PipelineLifecycle,
    ) {
        this.availableDiskBytes$ = observable(this.readDiskSpace());
        pipelineLifecycle.onProcessingFinished(() => this.refresh());
        void this.refreshCharging();
        this.watchCharging();
    }

    public getAvailableDiskBytes(): number | null {
        return this.availableDiskBytes$.get();
    }

    private readDiskSpace(): number | null {
        try {
            return this.diskSpace.getAvailableBytes();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[DeviceMonitor] free disk space read failed', { message });

            return null;
        }
    }

    private refresh(): void {
        void this.refreshCharging();
        this.availableDiskBytes$.set(this.readDiskSpace());
    }

    private async refreshCharging(): Promise<void> {
        try {
            const state = await this.deviceStateReader.read();
            this.isCharging$.set(state.isCharging);
        } catch (error: unknown) {
            this.logger.warn('[DeviceMonitor] charging state unreadable, keeping the last reading', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    private watchCharging(): void {
        try {
            Battery.addBatteryStateListener(({ batteryState }) => {
                this.isCharging$.set(
                    batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL,
                );
            });
        } catch {
            // listener unavailable (Expo Go): the pull refresh on pipeline events keeps the label honest enough
        }
    }
}

Container.register(
    DeviceMonitor,
    () =>
        new DeviceMonitor(
            Container.get(AppLogger),
            Container.get(DiskSpaceReader),
            Container.get(SystemDeviceStateReader),
            Container.get(PipelineLifecycle),
        ),
);
