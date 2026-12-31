import { File } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { ScenarioException } from './Exception/ScenarioException';
import { PackLocation } from './PackLocation';
import { WavReader } from './WavReader';
import { Pack } from './Value/Pack';

/** PackReader - reads and validates the manifest.json of the pushed
 * pack; null when no pack directory or manifest is present yet. */
export class PackReader {
    public constructor(private readonly location: PackLocation) {}

    public async read(): Promise<Pack | null> {
        const directory = this.location.getDirectoryPath();
        if (directory === null) {
            return null;
        }
        const manifestPath = `${directory}/${Pack.MANIFEST_FILE_NAME}`;
        const manifest = new File(WavReader.toFileUri(manifestPath));
        if (!manifest.exists) {
            return null;
        }
        try {
            const raw: unknown = JSON.parse(await manifest.text());

            return Pack.fromJson(raw);
        } catch (error: unknown) {
            if (error instanceof ScenarioException) {
                throw error;
            }
            throw new ScenarioException(
                `The scenario manifest is unreadable: ${manifestPath}`,
                'UNREADABLE_MANIFEST',
                error instanceof Error ? error : undefined,
            );
        }
    }
}

Container.register(PackReader, () => new PackReader(Container.get(PackLocation)));
