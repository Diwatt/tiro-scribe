import { File, Paths } from 'expo-file-system';
import type { ModelConfig } from '@/Api';
import { Container } from '@/Core/Container';
import { LlmRunner } from '@/InferenceModel';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import { LlmBenchBundle, LlmBenchBundleSource } from '../Value/LlmBenchBundle';

/**
 * LlmBenchBundleResolver - where the bench finds the LLM program: the pushed
 * Documents/llm-bench folder first, the `llm` capability on demand otherwise.
 * The runner needs the fast tokenizer and the chat template config: instruct
 * models answer an EOS immediately without the second one.
 */
export class LlmBenchBundleResolver {
    public static readonly LOCAL_DIRECTORY = 'llm-bench';

    public static readonly MODEL_FILE_NAME = 'model.pte';

    public static readonly TOKENIZER_CONFIG_FILE_NAME = 'tokenizer_config.json';

    public static readonly TOKENIZER_FILE_NAME = 'tokenizer.json';

    public constructor(
        private readonly downloader: Downloader,
        private readonly artifactStorage: ModelArtifactStorage,
    ) {}

    /** The three pushed files, or null as soon as one is missing. */
    public findLocal(): LlmBenchBundle | null {
        const directory = `${LlmBenchBundleResolver.getDocumentsPath()}${LlmBenchBundleResolver.LOCAL_DIRECTORY}`;
        const model = new File(`file://${directory}/${LlmBenchBundleResolver.MODEL_FILE_NAME}`);
        const tokenizer = new File(`file://${directory}/${LlmBenchBundleResolver.TOKENIZER_FILE_NAME}`);
        const tokenizerConfig = new File(`file://${directory}/${LlmBenchBundleResolver.TOKENIZER_CONFIG_FILE_NAME}`);
        if (!model.exists || !tokenizer.exists || !tokenizerConfig.exists) {
            return null;
        }

        return new LlmBenchBundle(model.uri, tokenizer.uri, tokenizerConfig.uri, LlmBenchBundleSource.Local);
    }

    /** The local bundle when it is on disk, the catalogue otherwise. */
    public async resolve(): Promise<LlmBenchBundle> {
        const local = this.findLocal();
        if (local !== null) {
            return local;
        }
        const download = await this.downloader.ensureDownloaded(LlmRunner.CAPABILITY);

        return new LlmBenchBundle(
            this.artifactStorage.getArtifact(download.config, 'model').getUri(),
            this.getTokenizerPathOf(download.config),
            this.artifactStorage.getArtifact(download.config, 'tokenizer_config').getUri(),
            LlmBenchBundleSource.Catalog,
        );
    }

    private static getDocumentsPath(): string {
        return Paths.document.uri.replace('file://', '');
    }

    /** The declared tokenizer.json wins; a bundle that only declares the role
     * `tokenizer` still resolves. The chat template comes from the dedicated
     * `tokenizer_config` role, never from the fast tokenizer. */
    private getTokenizerPathOf(config: ModelConfig): string {
        const tokenizerFile = config.files.find((file) => file.url.endsWith(LlmBenchBundleResolver.TOKENIZER_FILE_NAME));
        if (tokenizerFile !== undefined) {
            return this.artifactStorage.getUri(config, tokenizerFile);
        }

        return this.artifactStorage.getArtifact(config, 'tokenizer').getUri();
    }
}

Container.register(
    LlmBenchBundleResolver,
    () =>
        new LlmBenchBundleResolver(
            Container.get(Downloader),
            Container.get(ModelArtifactStorage),
        ),
);
