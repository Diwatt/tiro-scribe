import type { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import type { StorageFootprint } from '@/Service/Value/StorageFootprint';
import type { LoadedSettingsProfile } from './LoadedSettingsProfile';

/** What the settings presenter reads to build the settings tab view. */
export class LoadedSettings {
    public constructor(
        public readonly profile: LoadedSettingsProfile | null,
        public readonly isSecurityRead: boolean,
        public readonly isBiometricOn: boolean,
        public readonly storageFootprint: StorageFootprint | null,
        public readonly processingTiming: TranscriptionTiming | null,
        public readonly isScenarioEnabled: boolean,
    ) {}
}
