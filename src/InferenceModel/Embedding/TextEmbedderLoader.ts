import type { TextEmbedder } from 'react-native-executorch';
import { Container } from '@/Core/Container';
import type { EmbeddingBundle } from './Value/EmbeddingBundle';

/**
 * TextEmbedderLoader - wraps the library's imperative createTextEmbedder call
 * behind a dynamic import: the native ExecuTorch module throws at import time
 * without a JSI runtime, so test graphs never evaluate it.
 */
export class TextEmbedderLoader {
    public async load(bundle: EmbeddingBundle): Promise<TextEmbedder> {
        const executorch = await import('react-native-executorch');
        const config = {
            modelPath: bundle.modelPath,
            tokenizerPath: bundle.tokenizerPath,
            ...(bundle.defaultPrompt === undefined ? {} : { defaultPrompt: bundle.defaultPrompt }),
        };

        return await executorch.createTextEmbedder(config);
    }
}

Container.register(TextEmbedderLoader, () => new TextEmbedderLoader());
