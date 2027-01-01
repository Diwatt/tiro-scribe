import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { type LlmModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { LlmProbe, LlmProbePhase } from '../ModelLoading/LlmProbe';
import { ModelCache } from '../ModelLoading/ModelCache';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import { ActivityPhase } from '../Orchestration/Value/PipelineActivityReading';
import { StepDemand } from '../Throttle/Value/StepDemand';
import { PseudonymPrompt } from './PseudonymPrompt';
import { SymbolicNameChecker } from './SymbolicNameChecker';
import { PseudonymModelAccess } from './Value/PseudonymModelAccess';
import { SummaryProperNounCollection } from './Value/SummaryProperNounCollection';

/**
 * PseudonymSuggester - up to three symbolic pseudonyms from a summary, local
 * LLM only: the LLM waits for an idle pipeline and no foreign reservation.
 */
export class PseudonymSuggester {
    public static readonly RESERVATION_OWNER = 'pseudonym-suggester';
    public static readonly LLM_ESTIMATED_RAM_BYTES = 2_900_000_000;
    public static readonly MAX_NAMES = 3;
    public static readonly MAX_NEW_TOKENS = 200;
    public static readonly TEMPERATURE = 0.8;
    public static readonly TOP_P = 0.95;
    public static readonly TOP_K = 64;

    public constructor(
        private readonly modelAccess: PseudonymModelAccess,
        private readonly prompt: PseudonymPrompt,
        private readonly checker: SymbolicNameChecker,
        private readonly probe: LlmProbe,
        private readonly logger: AppLogger,
    ) {}

    /** Returns up to three valid symbolic pseudonyms in the encounter's
     * language, or an empty list on any degradation. An aborted signal leaves
     * the model untouched or releases its reservation at once. */
    public async suggest(
        summaryText: string,
        languageTag: string,
        signal?: AbortSignal,
    ): Promise<readonly string[]> {
        if (summaryText.trim() === '' || signal?.aborted === true) {
            return [];
        }
        try {
            return await this.suggestOnOwnModel(summaryText, languageTag, signal);
        } catch (error: unknown) {
            this.logger.warn('[PseudonymSuggester] suggestion failed, continuing without proposals', {
                message: ErrorMessage.describe(error),
            });

            return [];
        }
    }

    /** Up to three symbolic pseudonyms from a runner the caller already loaded
     * and reserved (the summary step reuses its LLM): no model-cache work. An
     * aborted signal stops the runner and yields no proposals. */
    public async suggestOnRunner(
        runner: LlmRunner,
        summaryText: string,
        languageTag: string,
        signal?: AbortSignal,
    ): Promise<readonly string[]> {
        if (summaryText.trim() === '' || signal?.aborted === true) {
            return [];
        }
        const stopOnAbort = (): void => {
            runner.stop();
        };
        signal?.addEventListener('abort', stopOnAbort, { once: true });
        try {
            const reply = await this.generate(runner, summaryText, languageTag);
            if (signal?.aborted) {
                return [];
            }

            return this.parseNames(reply, summaryText, languageTag);
        } catch (error: unknown) {
            this.logger.warn('[PseudonymSuggester] suggestion from the reserved runner failed', {
                message: ErrorMessage.describe(error),
            });

            return [];
        } finally {
            signal?.removeEventListener('abort', stopOnAbort);
        }
    }

    private static createRequirements(): StepDemand {
        return new StepDemand({
            capabilities: [LlmRunner.CAPABILITY],
            estimatedRamBytes: PseudonymSuggester.LLM_ESTIMATED_RAM_BYTES,
        });
    }

    private static getGenerationConfig(): llm.LLMGenerationConfig {
        return {
            enableThinking: false,
            maxNewTokens: PseudonymSuggester.MAX_NEW_TOKENS,
            temperature: PseudonymSuggester.TEMPERATURE,
            topK: PseudonymSuggester.TOP_K,
            topP: PseudonymSuggester.TOP_P,
        };
    }

    private async generate(runner: LlmRunner, summaryText: string, languageTag: string): Promise<string> {
        const tokens: string[] = [];
        const stats = await runner.generatePrompt(
            this.prompt.getSystemPrompt(languageTag),
            this.prompt.getUserPrompt(summaryText),
            PseudonymSuggester.getGenerationConfig(),
            (token) => {
                tokens.push(token);
            },
        );
        this.probe.logGeneration(LlmProbePhase.Pseudonym, stats, PseudonymSuggester.MAX_NEW_TOKENS);
        this.logger.debug('[PseudonymSuggester] llm call', {
            promptTokens: stats.prefill.numTokens,
            outputTokens: stats.numTokens,
            decodeMs: stats.durationMs,
        });

        return tokens.join('').trim();
    }

    /** True while the pipeline idles and no other owner keeps a model
     * reserved: the LLM never loads beside another heavy model. */
    private isModelRoomFree(): boolean {
        if (this.modelAccess.pipelineActivity.getReading().phase !== ActivityPhase.Idle) {
            return false;
        }

        return !this.modelAccess.modelCache.hasForeignReservation(PseudonymSuggester.RESERVATION_OWNER);
    }

    private async isModelAvailable(signal?: AbortSignal): Promise<boolean> {
        if (!(await this.modelAccess.modelConfigResolver.isInstalled(LlmRunner.CAPABILITY))) {
            this.logger.debug('[PseudonymSuggester] llm model not installed');

            return false;
        }
        if (!this.isModelRoomFree()) {
            this.logBusyRoomSkipped();

            return false;
        }
        await this.modelAccess.modelCache.freeExcept([LlmRunner.CAPABILITY]);
        if (signal?.aborted) {
            return false;
        }
        if (!this.isModelRoomFree()) {
            this.logBusyRoomSkipped();

            return false;
        }

        return true;
    }

    private logBusyRoomSkipped(): void {
        this.logger.debug('[PseudonymSuggester] suggestion skipped, the pipeline or another owner holds the models');
    }

    /** The reply's lines, trimmed then validated and deduplicated: the first
     * three valid images stay, one or two are kept as they come. */
    private parseNames(reply: string, summaryText: string, languageTag: string): readonly string[] {
        if (reply === '') {
            return [];
        }
        const properNouns = SummaryProperNounCollection.fromSummary(summaryText, languageTag);
        const names: string[] = [];
        for (const line of reply.split('\n')) {
            if (names.length === PseudonymSuggester.MAX_NAMES) {
                break;
            }
            const name = line.trim();
            if (!this.checker.isSymbolic(name, properNouns, languageTag)) {
                continue;
            }
            if (names.some((kept) => kept.toLocaleLowerCase() === name.toLocaleLowerCase())) {
                continue;
            }
            names.push(name);
        }

        return names;
    }

    /** One suggestion over the LLM this call loaded and reserved by itself:
     * the reservation is released whatever the outcome. */
    private async suggestOnOwnModel(
        summaryText: string,
        languageTag: string,
        signal?: AbortSignal,
    ): Promise<readonly string[]> {
        if (!(await this.isModelAvailable(signal))) {
            return [];
        }
        const requirements = PseudonymSuggester.createRequirements();
        const modelCache = this.modelAccess.modelCache;
        const deviceState = await this.modelAccess.deviceStateReader.read();
        await modelCache.load(requirements, deviceState.memory);
        const models = modelCache.reserve(PseudonymSuggester.RESERVATION_OWNER, requirements.capabilities);
        try {
            if (signal?.aborted) {
                return [];
            }
            const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();

            return await this.suggestOnRunner(runner, summaryText, languageTag, signal);
        } finally {
            modelCache.releaseReservations(PseudonymSuggester.RESERVATION_OWNER);
            await modelCache.freeUnreserved();
        }
    }
}

Container.register(
    PseudonymSuggester,
    () =>
        new PseudonymSuggester(
            new PseudonymModelAccess(
                Container.get(ModelConfigResolver),
                Container.get(ModelCache),
                Container.get(SystemDeviceStateReader),
                Container.get(PipelineActivity),
            ),
            Container.get(PseudonymPrompt),
            Container.get(SymbolicNameChecker),
            Container.get(LlmProbe),
            Container.get(AppLogger),
        ),
);
