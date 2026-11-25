import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { ScenarioResult } from '@/DevConsole/E2e/ScenarioResult';
import { ScenarioRunDirectory } from '@/DevConsole/E2e/ScenarioRunDirectory';

jest.mock('expo-file-system', () => {
    const written = new Map<string, string>();
    class MockFile {
        public readonly parentDirectory = { create: (): void => undefined };

        public readonly uri: string;

        public constructor(...parts: string[]) {
            this.uri = parts.join('/');
        }

        public get exists(): boolean {
            return written.has(this.uri);
        }

        public async text(): Promise<string> {
            return written.get(this.uri) ?? '';
        }

        public async write(content: string): Promise<void> {
            written.set(this.uri, content);
        }

        public delete(): void {
            written.delete(this.uri);
        }
    }

    return { File: MockFile, Paths: { document: { uri: 'file:///data/files/' } }, written };
});

const mockedModule = jest.requireMock('expo-file-system') as { written: Map<string, string> };

const manifestUri = (path: string): string => `file://${path}/${ScenarioRunDirectory.ENCOUNTERS_MANIFEST_FILE_NAME}`;

describe(ScenarioRunDirectory, () => {
    beforeEach(() => {
        mockedModule.written.clear();
    });

    it('open returns a run directory under Documents/e2e named after the scenario', async () => {
        const path = await new ScenarioRunDirectory().open('a-complete-transcription');

        expect(path.startsWith('/data/files/e2e/a-complete-transcription-')).toBe(true);
    });

    it('close writes the recorded metrics and the verdict, and returns the directory', async () => {
        const runDirectory = new ScenarioRunDirectory();
        const path = await runDirectory.open('a-complete-transcription');
        runDirectory.recordMetric('nb_units', 12, 'count');
        const result = new ScenarioResult('a-complete-transcription', [new AssertionResult('x', true, 'ok')], path);

        const closedPath = await runDirectory.close(result);

        expect(closedPath).toBe(path);
        const metrics = mockedModule.written.get(`file://${path}/metrics.jsonl`) ?? '';
        expect(JSON.parse(metrics.trim())).toMatchObject({ metric: 'nb_units', value: 12, unit: 'count', labels: {} });
        const verdict = JSON.parse(mockedModule.written.get(`file://${path}/verdict.json`) ?? '{}');
        expect(verdict.assertions[0].name).toBe('x');
        expect(verdict.runDirectoryPath).toBe(path);
    });

    it('recordMetric fails with RUN_DIRECTORY_NOT_OPEN before open', () => {
        expect(() => new ScenarioRunDirectory().recordMetric('nb_units', 1, 'count')).toThrow(
            expect.objectContaining({ code: 'RUN_DIRECTORY_NOT_OPEN' }),
        );
    });

    it('close fails with RUN_DIRECTORY_NOT_OPEN before open', async () => {
        const result = new ScenarioResult('a', [], '');

        await expect(new ScenarioRunDirectory().close(result)).rejects.toMatchObject({ code: 'RUN_DIRECTORY_NOT_OPEN' });
    });

    it('recordEncounter appends every created uuid to the run manifest', async () => {
        const runDirectory = new ScenarioRunDirectory();
        const path = await runDirectory.open('a-complete-transcription');

        await runDirectory.recordEncounter('uuid-1');
        await runDirectory.recordEncounter('uuid-2');

        expect(JSON.parse(mockedModule.written.get(manifestUri(path)) ?? '[]')).toEqual(['uuid-1', 'uuid-2']);
    });

    it('recordEncounter keeps one entry per uuid', async () => {
        const runDirectory = new ScenarioRunDirectory();
        const path = await runDirectory.open('a-complete-transcription');

        await runDirectory.recordEncounter('uuid-1');
        await runDirectory.recordEncounter('uuid-1');

        expect(JSON.parse(mockedModule.written.get(manifestUri(path)) ?? '[]')).toEqual(['uuid-1']);
    });

    it('forgetEncounter removes the cleaned-up uuid from the run manifest', async () => {
        const runDirectory = new ScenarioRunDirectory();
        const path = await runDirectory.open('a-complete-transcription');
        await runDirectory.recordEncounter('uuid-1');
        await runDirectory.recordEncounter('uuid-2');

        await runDirectory.forgetEncounter('uuid-1');

        expect(JSON.parse(mockedModule.written.get(manifestUri(path)) ?? '[]')).toEqual(['uuid-2']);
    });

    it('forgetEncounter deletes the manifest once it holds no uuid anymore', async () => {
        const runDirectory = new ScenarioRunDirectory();
        const path = await runDirectory.open('a-complete-transcription');
        await runDirectory.recordEncounter('uuid-1');

        await runDirectory.forgetEncounter('uuid-1');

        expect(mockedModule.written.has(manifestUri(path))).toBe(false);
    });

    it('forgetEncounter is a no-op when the run wrote no manifest', async () => {
        const runDirectory = new ScenarioRunDirectory();
        const path = await runDirectory.open('a-complete-transcription');

        await runDirectory.forgetEncounter('uuid-1');

        expect(mockedModule.written.has(manifestUri(path))).toBe(false);
    });
});
