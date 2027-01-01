import { File } from 'expo-file-system';
import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage, LlmException } from '@/Exception';
import type { LlmChatTemplate } from './LlmChatTemplate';
import { LlmChatTemplateReader } from './LlmChatTemplateReader';
import { LlmRunnerLoader } from './LlmRunnerLoader';
import type { LlmTextRunner } from './LlmTextRunner';
import type { LlmBundle } from './Value/LlmBundle';

/**
 * LlmRunner - the imperative handle on one ExecuTorch text-generation runner.
 * It applies the bundle's chat template before every generation; prefill and
 * decode run on the native worker thread (Model.executeAsync), so the JS
 * thread stays free between tokens while the caller awaits the wall time.
 */
export class LlmRunner {
    public static readonly CAPABILITY = 'llm';
    /** The bench peak of Gemma 4 E2B on the Pixel (2,69 GiB PSS) with headroom
     * for the tokenizer and the prompt buffers. */
    public static readonly ESTIMATED_RAM_BYTES = 2_900_000_000;

    private chatTemplate: LlmChatTemplate | null = null;
    private loadMs = 0;
    private runner: LlmTextRunner | null = null;

    public constructor(
        private readonly chatTemplateReader: LlmChatTemplateReader,
        private readonly runnerLoader: LlmRunnerLoader,
        private readonly logger: AppLogger,
    ) {}

    public dispose(): void {
        const runner = this.runner;
        const chatTemplate = this.chatTemplate;
        this.runner = null;
        this.chatTemplate = null;
        chatTemplate?.dispose();
        runner?.dispose();
        this.logger.debug('[LlmRunner] bundle disposed');
    }

    /** Generates the assistant answer to one user message through the bundle's
     * chat template; onToken sees every decoded token. The KV cache position
     * outlives a call, so a fresh single-turn prompt must reset it first. */
    public async generateChat(
        message: string,
        config?: llm.LLMGenerationConfig,
        onToken?: (token: string) => void,
    ): Promise<llm.LLMGenerationStats> {
        return this.generateText(
            this.requireChatTemplate().formatUserPrompt(message, config?.enableThinking),
            config,
            onToken,
        );
    }

    /** Generates the assistant answer to one system+user conversation: the
     * prompt is rendered by the bundle's template, so the caller passes the two
     * raw texts and the template owns every marker the model expects. */
    public async generatePrompt(
        system: string | null,
        user: string,
        config?: llm.LLMGenerationConfig,
        onToken?: (token: string) => void,
    ): Promise<llm.LLMGenerationStats> {
        return this.generateText(
            this.requireChatTemplate().formatPrompt(system, user, config?.enableThinking),
            config,
            onToken,
        );
    }

    public getKvCacheState(): llm.LLMKVCacheState {
        return this.requireRunner().getKvCacheState();
    }

    public getLoadMs(): number {
        return this.loadMs;
    }

    public isLoaded(): boolean {
        return this.runner !== null;
    }

    public async load(bundle: LlmBundle): Promise<void> {
        if (this.runner !== null) {
            throw new LlmException('The LLM runner is already loaded, dispose it first');
        }
        const startedAtMs = Date.now();
        try {
            const tokenizerConfigText = await new File(`file://${bundle.tokenizerConfigPath}`).text();
            this.chatTemplate = await this.chatTemplateReader.read(tokenizerConfigText);
            this.runner = await this.runnerLoader.load(bundle);
        } catch (error: unknown) {
            throw new LlmException(`The LLM bundle failed to load: ${ErrorMessage.describe(error)}`, LlmRunner.toError(error));
        }
        this.loadMs = Date.now() - startedAtMs;
        this.logger.debug('[LlmRunner] bundle loaded', { loadMs: this.loadMs, modelPath: bundle.modelPath });
    }

    public reset(targetPosition?: number): void {
        this.requireRunner().reset(targetPosition);
    }

    /** Stops the generation in flight at the next native step. */
    public stop(): void {
        this.requireRunner().stop();
    }

    private async generateText(
        prompt: string,
        config?: llm.LLMGenerationConfig,
        onToken?: (token: string) => void,
    ): Promise<llm.LLMGenerationStats> {
        const runner = this.requireRunner();
        try {
            runner.reset();

            return await runner.generate(prompt, config, onToken);
        } catch (error: unknown) {
            throw new LlmException(`The LLM generation failed: ${ErrorMessage.describe(error)}`, LlmRunner.toError(error));
        }
    }

    private requireChatTemplate(): LlmChatTemplate {
        if (this.chatTemplate === null) {
            throw new LlmException('The LLM chat template is not loaded');
        }

        return this.chatTemplate;
    }

    private requireRunner(): LlmTextRunner {
        if (this.runner === null) {
            throw new LlmException('The LLM runner is not loaded');
        }

        return this.runner;
    }

    private static toError(error: unknown): Error {
        return error instanceof Error ? error : new Error(String(error));
    }
}

Container.register(
    LlmRunner,
    () =>
        new LlmRunner(
            Container.get(LlmChatTemplateReader),
            Container.get(LlmRunnerLoader),
            Container.get(AppLogger),
        ),
);
