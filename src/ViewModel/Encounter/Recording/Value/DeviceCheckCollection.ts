import type { SystemDeviceStateReader } from '@/Pipeline';
import type { DiskSpaceAvailability } from '@/ViewModel/Device/DiskSpaceAvailability';
import type { RecordingReadiness } from '@/ViewModel/ModelCatalog/RecordingReadiness';

/** What the pre-encounter sheet verifies before a capture: the recording gate,
 * the free disk space and the device state the checks read. */
export class DeviceCheckCollection {
    public constructor(
        public readonly readiness: RecordingReadiness,
        public readonly diskSpace: DiskSpaceAvailability,
        public readonly deviceStateReader: SystemDeviceStateReader,
    ) {}
}
