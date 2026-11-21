import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import type { AudioEncryptionResult } from '../Data/AudioEncryptionResult';
import { ConsoleNotification, NotificationKind } from '../Data/ConsoleNotification';
import { FixtureIngestSnapshot } from '../Data/FixtureIngestSnapshot';
import { AudioIngestException } from '../Exception/AudioIngestException';
import { FixtureException } from '../Exception/FixtureException';
import { AudioFileEncryptor } from '../Ingest/AudioFileEncryptor';
import { AudioScanner } from '../Ingest/AudioScanner';
import { EncounterSeeder } from '../Seed/EncounterSeeder';

/** ViewModel of the Ingest tab: scan a device directory, encrypt raw audio to .dat, seed an encounter from a .dat. */
export class FixtureIngestState {
    public readonly state$ = observable(new FixtureIngestSnapshot());

    public constructor(
        private readonly scanner: AudioScanner,
        private readonly encryptor: AudioFileEncryptor,
        private readonly encounterSeeder: EncounterSeeder,
        private readonly therapistRepository: TherapistRepository,
        private readonly logger: AppLogger,
    ) {}

    /** The first scanned file without an encrypted copy, or an empty string. */
    public getFirstUnencryptedPath(): string {
        return this.state$.files.get().find((file) => !file.isEncrypted())?.path ?? '';
    }

    public setSourceDirectory(directory: string): void {
        this.state$.assign({ sourceDirectory: directory, error: null });
    }

    /** Scan errors land in the state; they are not rethrown. */
    public async scanSourceDirectory(): Promise<void> {
        const directory = this.state$.sourceDirectory.get();
        this.state$.assign({ error: null, notification: null });

        if (directory.length === 0) {
            this.state$.files.set([]);

            return;
        }

        this.state$.isLoading.set(true);
        try {
            this.state$.files.set(await this.scanner.scan(directory));
        } catch (error: unknown) {
            const message = `Scan failed: ${FixtureIngestState.getMessageOf(error)}`;
            this.state$.assign({ error: message, notification: new ConsoleNotification(message, NotificationKind.Error) });
            this.logger.error('FixtureIngestState: scan failed', { message });
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    /** @throws {AudioIngestException} After reporting the failure in the state. */
    public async encryptFile(sourcePath: string): Promise<void> {
        await this.runEncryption(async () => {
            const result = await this.encryptor.encrypt(sourcePath);
            this.state$.notification.set(new ConsoleNotification(result.getSummary(), NotificationKind.Success));

            return [result];
        });
    }

    /** @throws {AudioIngestException} After reporting the failure in the state. */
    public async encryptAllUnencrypted(): Promise<void> {
        const sourcePaths = this.state$.files
            .get()
            .filter((file) => !file.isEncrypted())
            .map((file) => file.path);

        await this.runEncryption(async () => {
            const results = await this.encryptor.encryptAll(sourcePaths);
            if (results.length > 0) {
                this.state$.notification.set(
                    new ConsoleNotification(`${results.length} file(s) encrypted`, NotificationKind.Success),
                );
            }

            return results;
        });
    }

    /** @throws {FixtureException} When no therapist exists or seeding fails, after reporting it in the state. */
    public async seedEncounter(encryptedPath: string, durationMs: number): Promise<void> {
        this.startOperation();
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (!therapist) {
                throw new FixtureException(
                    'No persisted therapist. Enroll the dev therapist first.',
                    'THERAPIST_NOT_FOUND',
                );
            }

            const seededEncounter = await this.encounterSeeder.seed(therapist.getUuid(), encryptedPath, durationMs);
            this.state$.assign({
                lastSeededEncounter: seededEncounter,
                notification: new ConsoleNotification(
                    `Encounter seeded: ${seededEncounter.getSummary()}`,
                    NotificationKind.Success,
                ),
            });
        } catch (error: unknown) {
            this.reportFailure(error, 'FixtureIngestState: encounter seeding failed');
            if (error instanceof FixtureException) {
                throw error;
            }
            throw new FixtureException(
                FixtureIngestState.getMessageOf(error),
                'FIXTURE_FAILED',
                error instanceof Error ? error : undefined,
            );
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    public dismissNotification(): void {
        this.state$.notification.set(null);
    }

    private async runEncryption(encrypt: () => Promise<AudioEncryptionResult[]>): Promise<void> {
        this.startOperation();
        this.state$.lastEncryption.set(null);
        try {
            const results = await encrypt();
            if (results.length > 0) {
                this.state$.lastEncryption.set(results[results.length - 1]);
            }
            for (const result of results) {
                this.markEncrypted(result);
            }
        } catch (error: unknown) {
            this.reportFailure(error, 'FixtureIngestState: encryption failed');
            if (error instanceof AudioIngestException) {
                throw error;
            }
            throw new AudioIngestException(FixtureIngestState.getMessageOf(error), 'UNKNOWN_ERROR');
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    private startOperation(): void {
        this.state$.assign({ isLoading: true, error: null, notification: null });
    }

    private reportFailure(error: unknown, logMessage: string): void {
        const message = FixtureIngestState.getMessageOf(error);
        this.state$.assign({ error: message, notification: new ConsoleNotification(message, NotificationKind.Error) });
        this.logger.error(logMessage, { message, stack: error instanceof Error ? error.stack : undefined });
    }

    private markEncrypted(result: AudioEncryptionResult): void {
        this.state$.files.set(
            this.state$.files
                .get()
                .map((file) =>
                    file.path === result.source.path
                        ? file.withEncryptedCopy(result.encrypted.path, result.durationMs)
                        : file,
                ),
        );
    }

    private static getMessageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    FixtureIngestState,
    () =>
        new FixtureIngestState(
            Container.get(AudioScanner),
            Container.get(AudioFileEncryptor),
            Container.get(EncounterSeeder),
            Container.get(TherapistRepository),
            Container.get(AppLogger),
        ),
);
