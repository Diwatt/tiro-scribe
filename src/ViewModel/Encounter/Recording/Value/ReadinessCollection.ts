import type { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';
import type { RecordingReadiness } from '@/ViewModel/ModelCatalog/RecordingReadiness';

/** What gates a capture on this device: whether recording is allowed, and the
 * settings page that opens to unblock it. */
export class ReadinessCollection {
    public constructor(
        public readonly readiness: RecordingReadiness,
        public readonly settingsOpener: DeviceSettingsOpener,
    ) {}
}
