import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { BootTuningEvent } from './Value/BootTuningEvent';

/**
 * BootTuningReporter - emits the tuning journal's boot line: the device
 * identity, the memory reading and the calibration in effect when the
 * journal starts (boot or a bench reset).
 */
export class BootTuningReporter {
    public constructor(
        private readonly logger: AppLogger,
        private readonly deviceStateReader: SystemDeviceStateReader,
    ) {}

    public async report(loadedCalibration: AdaptiveDutyCycleCalibration | null): Promise<BootTuningEvent> {
        let totalMemoryMb: number | null = null;
        let isLowRamDevice: boolean | null = null;
        try {
            const deviceState = await this.deviceStateReader.read();
            if (deviceState.memory !== null) {
                totalMemoryMb = Math.round(deviceState.memory.totalBytes / 1_000_000);
                isLowRamDevice = deviceState.memory.isLowRamDevice;
            }
        } catch {
            // observability only: the boot line still emits with null memory fields
        }
        const bootEvent = BootTuningEvent.create(totalMemoryMb, isLowRamDevice, loadedCalibration);
        this.logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(bootEvent);

        return bootEvent;
    }
}

Container.register(
    BootTuningReporter,
    () => new BootTuningReporter(Container.get(AppLogger), Container.get(SystemDeviceStateReader)),
);
