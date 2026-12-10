import type { llm } from 'react-native-executorch';
import { Container } from '@/Core/Container';
import type { LlmBundle } from './Value/LlmBundle';

/**
 * LlmRunnerLoader - loads the native ExecuTorch runner for one bundle. The
 * module is imported lazily so a test graph never loads it.
 */
export class LlmRunnerLoader {
    public async load(bundle: LlmBundle): Promise<llm.LLMRunner> {
        const { llm } = await import('react-native-executorch');

        return llm.createLLMRunner(bundle.modelPath, bundle.tokenizerPath);
    }
}

Container.register(LlmRunnerLoader, () => new LlmRunnerLoader());
