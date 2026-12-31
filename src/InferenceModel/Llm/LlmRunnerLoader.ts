import { Container } from '@/Core/Container';
import type { LlmTextRunner } from './LlmTextRunner';
import type { LlmBundle } from './Value/LlmBundle';

/**
 * LlmRunnerLoader - loads the native model and tokenizer for one bundle and
 * wraps them in the asynchronous text runner. Both imports stay dynamic: the
 * native ExecuTorch module throws at import time without a JSI runtime, so
 * test graphs never evaluate it.
 */
export class LlmRunnerLoader {
    public async load(bundle: LlmBundle): Promise<LlmTextRunner> {
        const executorch = await import('react-native-executorch');
        const { LlmTextRunner } = await import('./LlmTextRunner');
        const model = await executorch.wrapAsync(executorch.loadModel)(bundle.modelPath);
        let tokenizer: ReturnType<typeof executorch.nlp.loadTokenizer>;
        try {
            tokenizer = await executorch.wrapAsync(executorch.nlp.loadTokenizer)(bundle.tokenizerPath);
        } catch (error: unknown) {
            model.dispose();
            throw error;
        }
        try {
            return new LlmTextRunner(model, tokenizer);
        } catch (error: unknown) {
            model.dispose();
            tokenizer.dispose();
            throw error;
        }
    }
}

Container.register(LlmRunnerLoader, () => new LlmRunnerLoader());
