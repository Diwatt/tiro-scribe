import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import type { StorageFootprint } from '@/Service/StorageFootprint';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import type { LoadedSettingsProfile } from './Value/LoadedSettingsProfile';
import { SettingsHomeView } from './Value/SettingsHomeView';
import { SettingsProfileView } from './Value/SettingsProfileView';
import type { SettingsReadings } from './Value/SettingsReadings';
import { SettingsSecurityView } from './Value/SettingsSecurityView';
import { SettingsStorageView } from './Value/SettingsStorageView';

/** SettingsPresenter - the wording of the settings tab and its pages: the
 * therapist card, the row values, the profile, the security toggle and the
 * storage shares. */
export class SettingsPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly settingsFormatter: SettingsFormatter,
    ) {}

    public getHomeView(readings: SettingsReadings): SettingsHomeView {
        return new SettingsHomeView(
            readings.profile === null ? '' : this.settingsFormatter.getInitials(readings.profile.name),
            readings.profile === null
                ? ''
                : this.settingsFormatter.getProfileDetail(readings.profile.email, readings.profile.languageTag),
            readings.isSecurityRead ? this.settingsFormatter.getSecurityLabel(readings.isBiometricOn) : '',
            this.getSizeLabel(readings.storageFootprint),
            readings.processingTiming === null
                ? ''
                : this.settingsFormatter.getProcessingLabel(readings.processingTiming),
            readings.isScenarioEnabled,
        );
    }

    public getProfileView(profile: LoadedSettingsProfile | null): SettingsProfileView {
        return new SettingsProfileView(
            profile === null ? '' : this.settingsFormatter.getLanguageLabel(profile.languageTag),
            profile?.email ?? '',
        );
    }

    public getSecurityView(isBiometricOn: boolean, hasSecurityError: boolean): SettingsSecurityView {
        return new SettingsSecurityView(
            isBiometricOn,
            hasSecurityError ? this.localization.getLL().securityPage.errorBiometry() : null,
        );
    }

    public getStorageView(storageFootprint: StorageFootprint | null): SettingsStorageView {
        return new SettingsStorageView(
            this.getSizeLabel(storageFootprint),
            storageFootprint === null ? [] : this.settingsFormatter.getShares(storageFootprint),
        );
    }

    private getSizeLabel(storageFootprint: StorageFootprint | null): string {
        if (storageFootprint === null) {
            return '';
        }

        return this.settingsFormatter.getSizeLabel(storageFootprint.getTotalBytes());
    }
}

Container.register(
    SettingsPresenter,
    () => new SettingsPresenter(Container.get(Localization), Container.get(SettingsFormatter)),
);
