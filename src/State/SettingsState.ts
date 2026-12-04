import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { TherapistRepository } from '@/Repository';
import { SettingsDisplay, type StorageShare } from '@/Screen/Display';
import { DatabaseKeyfileStore } from '@/Security';
import { StorageFootprintReader } from '@/Service/StorageFootprintReader';

/**
 * SettingsState - the settings tab and its pages, read from the device: the
 * therapist row (identity, working language), the vault keyfile (unlock
 * methods) and the disk footprint. Each source loads on its own, so one
 * unreadable source never blanks the others.
 */
export class SettingsState {
    public static readonly ABOUT_TAPS_TO_DEV_CONSOLE = 5;
    public static readonly DEV_CONSOLE_PATH = '/dev-console';

    public readonly email: Observable<string> = observable('');
    public readonly initials: Observable<string> = observable('');
    public readonly isBiometricOn: Observable<boolean> = observable(false);
    public readonly languageLabel: Observable<string> = observable('');
    public readonly profileDetail: Observable<string> = observable('');
    public readonly securityValue: Observable<string> = observable('');
    public readonly storageShares: Observable<StorageShare[]> = observable<StorageShare[]>([]);
    public readonly storageValue: Observable<string> = observable('');

    private nbAboutTaps = 0;

    public constructor(
        private readonly therapistRepository: TherapistRepository,
        private readonly databaseKeyfile: DatabaseKeyfileStore,
        private readonly storageFootprintReader: StorageFootprintReader,
        private readonly settingsDisplay: SettingsDisplay,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
    ) {}

    public async load(): Promise<void> {
        await Promise.all([this.loadProfile(), this.loadSecurity(), this.loadStorage()]);
    }

    /** The fifth consecutive tap on "About" opens the developer console. */
    public registerAboutTap(): void {
        this.nbAboutTaps += 1;
        if (this.nbAboutTaps < SettingsState.ABOUT_TAPS_TO_DEV_CONSOLE) {
            return;
        }
        this.nbAboutTaps = 0;
        this.appRouter.push(SettingsState.DEV_CONSOLE_PATH);
    }

    private async loadProfile(): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist === null) {
                return;
            }
            this.email.set(therapist.getEmail());
            this.initials.set(this.settingsDisplay.getInitialsOf(therapist.getName()));
            this.languageLabel.set(this.settingsDisplay.getLanguageLabelOf(therapist.getDefaultLanguageTag()));
            this.profileDetail.set(
                this.settingsDisplay.getProfileDetailOf(therapist.getEmail(), therapist.getDefaultLanguageTag()),
            );
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] profile load failed', { message: SettingsState.getMessageOf(error) });
        }
    }

    /** The master password always unlocks the vault; the keyfile's biometry slot adds Face ID. */
    private async loadSecurity(): Promise<void> {
        try {
            const hasBiometry =
                (await this.databaseKeyfile.exists()) && (await this.databaseKeyfile.read()).slots.biometry !== undefined;
            this.isBiometricOn.set(hasBiometry);
            this.securityValue.set(this.settingsDisplay.getSecurityLabelOf(hasBiometry));
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] security load failed', { message: SettingsState.getMessageOf(error) });
        }
    }

    private async loadStorage(): Promise<void> {
        try {
            const storageFootprint = await this.storageFootprintReader.measure();
            this.storageValue.set(this.settingsDisplay.getSizeLabelOf(storageFootprint.getTotalBytes()));
            this.storageShares.set(this.settingsDisplay.getSharesOf(storageFootprint));
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] storage load failed', { message: SettingsState.getMessageOf(error) });
        }
    }

    private static getMessageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    SettingsState,
    () =>
        new SettingsState(
            Container.get(TherapistRepository),
            Container.get(DatabaseKeyfileStore),
            Container.get(StorageFootprintReader),
            Container.get(SettingsDisplay),
            Container.get(AppRouter),
            Container.get(AppLogger),
        ),
);
