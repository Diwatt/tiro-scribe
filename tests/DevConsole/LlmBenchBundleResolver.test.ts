import { File, Paths } from 'expo-file-system';
import { LlmBenchBundleResolver } from '@/DevConsole/Benchmark/LlmBenchBundleResolver';
import { LlmBenchBundleSource } from '@/DevConsole/Value/LlmBenchBundle';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

const MODEL_URL = 'https://host.example/gemma/model.pte';
const TOKENIZER_URL = 'https://host.example/gemma/tokenizer.json';
const TOKENIZER_CONFIG_URL = 'https://host.example/gemma/tokenizer_config.json';

function makeConfig(files: Array<{ role: string; url: string }>): { files: Array<{ role: string; url: string }> } {
    return { files };
}

function createResolver(options: { downloaderRejects?: boolean; files?: Array<{ role: string; url: string }> } = {}): {
    artifactStorage: ModelArtifactStorage;
    downloader: Downloader;
    resolver: LlmBenchBundleResolver;
} {
    const config = makeConfig(
        options.files ?? [
            { role: 'model', url: MODEL_URL },
            { role: 'tokenizer', url: TOKENIZER_URL },
            { role: 'tokenizer_config', url: TOKENIZER_CONFIG_URL },
        ],
    );
    const downloader = {
        ensureDownloaded: options.downloaderRejects === true
            ? jest.fn().mockRejectedValue(new Error('offline and not installed'))
            : jest.fn().mockResolvedValue({ config }),
    } as unknown as Downloader;
    const artifactStorage = {
        getArtifact: jest.fn((_config: unknown, role: string) => ({
            getUri: () => config.files.find((file) => file.role === role)?.url ?? `/models/${role}`,
        })),
        getUri: jest.fn((_config: unknown, file: { url: string }) => file.url),
    } as unknown as ModelArtifactStorage;

    return { artifactStorage, downloader, resolver: new LlmBenchBundleResolver(downloader, artifactStorage) };
}

function getLocalFilePathOf(fileName: string): string {
    return `${Paths.document.uri}${LlmBenchBundleResolver.LOCAL_DIRECTORY}/${fileName}`;
}

const LOCAL_BUNDLE_FILE_NAMES = [
    LlmBenchBundleResolver.MODEL_FILE_NAME,
    LlmBenchBundleResolver.TOKENIZER_FILE_NAME,
    LlmBenchBundleResolver.TOKENIZER_CONFIG_FILE_NAME,
];

function removeLocalBundle(): void {
    for (const fileName of LOCAL_BUNDLE_FILE_NAMES) {
        const file = new File(getLocalFilePathOf(fileName));
        if (file.exists) {
            file.delete();
        }
    }
}

function seedLocalBundle(): void {
    for (const fileName of LOCAL_BUNDLE_FILE_NAMES) {
        const file = new File(getLocalFilePathOf(fileName));
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write('');
    }
}

describe(LlmBenchBundleResolver, () => {
    beforeEach(() => {
        removeLocalBundle();
    });

    afterEach(() => {
        removeLocalBundle();
    });

    it('finds no local bundle while a pushed file is missing', () => {
        const model = new File(getLocalFilePathOf(LlmBenchBundleResolver.MODEL_FILE_NAME));
        model.parentDirectory.create({ intermediates: true, idempotent: true });
        model.write('');
        const { resolver } = createResolver();

        expect(resolver.findLocal()).toBeNull();
    });

    it('finds the local bundle when both pushed files exist', () => {
        seedLocalBundle();
        const { resolver } = createResolver();

        const bundle = resolver.findLocal();

        expect(bundle?.source).toBe(LlmBenchBundleSource.Local);
        expect(bundle?.modelPath).toBe(
            new File(getLocalFilePathOf(LlmBenchBundleResolver.MODEL_FILE_NAME)).uri.replace('file://', ''),
        );
        expect(bundle?.tokenizerPath).toBe(
            new File(getLocalFilePathOf(LlmBenchBundleResolver.TOKENIZER_FILE_NAME)).uri.replace('file://', ''),
        );
        expect(bundle?.tokenizerConfigPath).toBe(
            new File(getLocalFilePathOf(LlmBenchBundleResolver.TOKENIZER_CONFIG_FILE_NAME)).uri.replace('file://', ''),
        );
    });

    it('resolves the local bundle without any download', async () => {
        seedLocalBundle();
        const { downloader, resolver } = createResolver();

        const bundle = await resolver.resolve();

        expect(bundle.source).toBe(LlmBenchBundleSource.Local);
        expect(downloader.ensureDownloaded).not.toHaveBeenCalled();
    });

    it('resolves the catalogue bundle with the model and the tokenizer.json file', async () => {
        const { artifactStorage, downloader, resolver } = createResolver();

        const bundle = await resolver.resolve();

        expect(downloader.ensureDownloaded).toHaveBeenCalledWith('llm');
        expect(artifactStorage.getArtifact).toHaveBeenCalledWith(expect.anything(), 'model');
        expect(artifactStorage.getArtifact).toHaveBeenCalledWith(expect.anything(), 'tokenizer_config');
        expect(artifactStorage.getUri).toHaveBeenCalledWith(expect.anything(), { role: 'tokenizer', url: TOKENIZER_URL });
        expect(bundle.source).toBe(LlmBenchBundleSource.Catalog);
        expect(bundle.modelPath).toBe(MODEL_URL);
        expect(bundle.tokenizerPath).toBe(TOKENIZER_URL);
        expect(bundle.tokenizerConfigPath).toBe(TOKENIZER_CONFIG_URL);
    });

    it('falls back to the tokenizer role when the bundle declares no tokenizer.json', async () => {
        const { artifactStorage, resolver } = createResolver({
            files: [
                { role: 'model', url: MODEL_URL },
                { role: 'tokenizer_config', url: TOKENIZER_CONFIG_URL },
            ],
        });

        const bundle = await resolver.resolve();

        expect(artifactStorage.getArtifact).toHaveBeenCalledWith(expect.anything(), 'tokenizer');
        expect(bundle.tokenizerPath).toBe('/models/tokenizer');
    });

    it('propagates the download failure', async () => {
        const { resolver } = createResolver({ downloaderRejects: true });

        await expect(resolver.resolve()).rejects.toThrow('offline and not installed');
    });
});
