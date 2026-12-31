import { LlmBundle } from '@/InferenceModel';

/** Where the bench found the LLM bundle: the hand-pushed local folder, or the
 * catalogue download path. */
export enum LlmBenchBundleSource {
    Catalogue = 'catalogue',
    Local = 'local',
}

/**
 * LlmBenchBundle - one resolved bundle and where it came from; the paths are
 * already normalized by the LlmBundle it extends.
 */
export class LlmBenchBundle extends LlmBundle {
    public constructor(
        modelPath: string,
        tokenizerPath: string,
        tokenizerConfigPath: string,
        public readonly source: LlmBenchBundleSource,
    ) {
        super(modelPath, tokenizerPath, tokenizerConfigPath);
    }
}
