import { File } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { ScenarioException } from './Exception/ScenarioException';
import { ScenarioPackLocation } from './ScenarioPackLocation';
import { ScenarioWavReader } from './ScenarioWavReader';
import { ScenarioPack } from './Value/ScenarioPack';

/** ScenarioPackReader - reads and validates the manifest.json of the pushed
 * pack; null when no pack directory or manifest is present yet. */
export class ScenarioPackReader {
    public constructor(private readonly location: ScenarioPackLocation) {}

    public async read(): Promise<ScenarioPack | null> {
        const directory = this.location.getDirectoryPath();
        if (directory === null) {
            return null;
        }
        const manifestPath = `${directory}/${ScenarioPack.MANIFEST_FILE_NAME}`;
        const manifest = new File(ScenarioWavReader.toFileUri(manifestPath));
        if (!manifest.exists) {
            return null;
        }
        try {
            const raw: unknown = JSON.parse(await manifest.text());

            return ScenarioPack.fromJson(raw);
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

Container.register(ScenarioPackReader, () => new ScenarioPackReader(Container.get(ScenarioPackLocation)));
