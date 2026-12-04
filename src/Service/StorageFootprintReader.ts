import { File } from 'expo-file-system';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { StorageFootprint } from './StorageFootprint';

/**
 * StorageFootprintReader - measures what Tiro keeps on disk: the encrypted audio still
 * awaiting its final pass, the encrypted database and the installed models.
 * A shredded recording keeps its stored path, so a missing file weighs 0.
 */
export class StorageFootprintReader {
    public static readonly FILE_SCHEME = 'file://';

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly modelArtifactStorage: ModelArtifactStorage,
        private readonly appConfig: AppConfig,
    ) {}

    public async measure(): Promise<StorageFootprint> {
        return new StorageFootprint(
            await this.measureAudioBytes(),
            SqlCipherConnection.getDiskSizeOf(this.appConfig.databaseName),
            this.modelArtifactStorage.getTotalSize(),
        );
    }

    private async measureAudioBytes(): Promise<number> {
        const encounters = await this.encounterRepository.listAll();
        let audioBytes = 0;
        for (const encounter of encounters) {
            for (const encryptedPath of encounter.getEncryptedAudioPaths()) {
                const file = new File(StorageFootprintReader.toFileUri(encryptedPath));
                audioBytes += file.exists ? file.size : 0;
            }
        }

        return audioBytes;
    }

    private static toFileUri(path: string): string {
        return path.startsWith(StorageFootprintReader.FILE_SCHEME) ? path : `${StorageFootprintReader.FILE_SCHEME}${path}`;
    }
}

Container.register(
    StorageFootprintReader,
    () =>
        new StorageFootprintReader(
            Container.get(EncounterRepository),
            new ModelArtifactStorage(Container.get(AppLogger), Container.get(AppConfig)),
            Container.get(AppConfig),
        ),
);
