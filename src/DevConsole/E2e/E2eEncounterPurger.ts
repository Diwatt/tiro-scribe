import { Directory, File } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { ScenarioRunDirectory } from './ScenarioRunDirectory';

/**
 * E2eEncounterPurger - deletes the encounters the bench left behind (audio files included),
 * so a killed run never loads the next boot with its leftovers. Every run lists the uuids it
 * creates in the manifest of its run directory; this purge deletes only what the manifests
 * list - a user-recorded session is never touched.
 */
export class E2eEncounterPurger {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly runsRootPath: string,
        private readonly logger: AppLogger,
    ) {}

    /** Deletes the encounters the run manifests of earlier runs list, then clears those
     * manifests. Returns the purge count. */
    public async purgeLeftovers(): Promise<number> {
        const runsDirectory = new Directory(`file://${this.runsRootPath}`);
        if (!runsDirectory.exists) {
            return 0;
        }
        let nbPurged = 0;
        for (const entry of runsDirectory.list()) {
            const manifest = new File(entry.uri, ScenarioRunDirectory.ENCOUNTERS_MANIFEST_FILE_NAME);
            if (manifest.exists) {
                nbPurged += await this.purgeManifest(manifest);
            }
        }
        if (nbPurged > 0) {
            this.logger.info('[E2eEncounterPurger] leftovers purged', { nbEncounters: nbPurged });
        }

        return nbPurged;
    }

    /** Deletes one encounter the run just created (audio files included). */
    public async purgeEncounter(encounter: Encounter): Promise<void> {
        for (const path of encounter.getEncryptedAudioPaths()) {
            const file = new File(`file://${path}`);
            if (file.exists) {
                file.delete();
            }
        }
        await this.encounterRepository.delete(encounter);
        this.logger.debug('[E2eEncounterPurger] encounter purged', { encounterUuid: encounter.getUuid() });
    }

    private async purgeManifest(manifest: File): Promise<number> {
        let nbPurged = 0;
        for (const encounterUuid of await this.readEncounterUuids(manifest)) {
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter != null) {
                await this.purgeEncounter(encounter);
                nbPurged += 1;
            }
        }
        manifest.delete();

        return nbPurged;
    }

    private async readEncounterUuids(manifest: File): Promise<string[]> {
        const parsed: unknown = JSON.parse(await manifest.text());

        return Array.isArray(parsed) ? parsed.filter((uuid): uuid is string => typeof uuid === 'string') : [];
    }
}

Container.register(
    E2eEncounterPurger,
    () =>
        new E2eEncounterPurger(
            Container.get(EncounterRepository),
            ScenarioRunDirectory.RUNS_ROOT_PATH,
            Container.get(AppLogger),
        ),
);
