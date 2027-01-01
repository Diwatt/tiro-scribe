import type { ModelInstallationAnnouncer } from '@/InferenceModel';
import type { ActiveRecordingTracker } from '../../DeviceState/ActiveRecordingTracker';
import type { AppStateObserver } from '../../DeviceState/AppStateObserver';

/**
 * ProcessingSignal - the announcement signals the lifecycle subscribes to: the
 * recording start and stop, a freshly installed model and the app foreground.
 */
export class ProcessingSignal {
    public constructor(
        public readonly recordingStatus: ActiveRecordingTracker,
        public readonly modelInstallationAnnouncer: ModelInstallationAnnouncer,
        public readonly appStateObserver: AppStateObserver,
    ) {}
}
