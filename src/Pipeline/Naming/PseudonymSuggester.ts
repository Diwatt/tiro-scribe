import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { type LlmModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { ModelCache } from '../ModelLoading/ModelCache';
import { StepDemand } from '../Throttle/Value/StepDemand';
import { PseudonymPrompt } from './PseudonymPrompt';
import { SymbolicNameChecker } from './SymbolicNameChecker';
import { SummaryProperNounCollection } from './Value/SummaryProperNounCollection';

/**
 * PseudonymSuggester - up to three symbolic pseudonyms for a new subject from
 * its first summary, local LLM only (capability `llm`, other models freed
 * first); any degradation returns an empty list, never a blocked screen.
 */
export class PseudonymSuggester {
    public static readonly RESERVATION_OWNER = 'pseudonym-suggester';
    public static readonly LLM_ESTIMATED_RAM_BYTES = 2_900_000_000;
    public static readonly MAX_NAMES = 3;
    public static readonly MAX_NEW_TOKENS = 160;
    public static readonly TEMPERATURE = 0.8;
    public static readonly TOP_P = 0.95;
    public static readonly TOP_K = 64;
    private static readonly BULLET_MARKERS = '–—•*-';
    private static readonly ENUMERATION_MARKERS = '.)';
    private static readonly DIGITS = '0123456789';

    public constructor(
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly modelCache: ModelCache,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly prompt: PseudonymPrompt,
        private readonly checker: SymbolicNameChecker,
        private readonly logger: AppLogger,
    ) {}

    /** Returns up to three valid symbolic pseudonyms in the encounter's
     * language, or an empty list on any degradation. */
    public async suggest(summaryText: string, languageTag: string): Promise<readonly string[]> {
        if (summaryText.trim() === '') {
            return [];
        }
        try {
            if (!(await this.modelConfigResolver.isInstalled(LlmRunner.CAPABILITY))) {
                this.logger.debug('[PseudonymSuggester] llm model not installed');

                return [];
            }
            const requirements = PseudonymSuggester.createRequirements();
            await this.modelCache.freeExcept([LlmRunner.CAPABILITY]);
            const deviceState = await this.deviceStateReader.read();
            await this.modelCache.load(requirements, deviceState.memory);
            const models = this.modelCache.reserve(PseudonymSuggester.RESERVATION_OWNER, requirements.capabilities);
            try {
                const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();

                return await this.suggestOnRunner(runner, summaryText, languageTag);
            } finally {
                this.modelCache.releaseReservations(PseudonymSuggester.RESERVATION_OWNER);
                await this.modelCache.freeUnreserved();
            }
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
            canUseAccelerator: false,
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

    private static getLeadingDigitCount(text: string): number {
        let count = 0;
        while (count < text.length && PseudonymSuggester.DIGITS.includes(text.charAt(count))) {
            count += 1;
        }

        return count;
    }

    private static stripListMarker(line: string): string {
        const text = line.trim();
        if (text === '') {
            return '';
        }
        if (PseudonymSuggester.BULLET_MARKERS.includes(text.charAt(0))) {
            return text.slice(1).trimStart();
        }
        const digits = PseudonymSuggester.getLeadingDigitCount(text);
        if (digits > 0 && PseudonymSuggester.ENUMERATION_MARKERS.includes(text.charAt(digits))) {
            return text.slice(digits + 1).trimStart();
        }

        return text;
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
        this.logger.debug('[PseudonymSuggester] llm call', {
            promptTokens: stats.prefill.numTokens,
            outputTokens: stats.numTokens,
            decodeMs: stats.durationMs,
        });

        return tokens.join('').trim();
    }

    /** The reply's lines, stripped of list markers, filtered and deduplicated:
     * the first three valid images stay, one or two are kept as they come. */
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
            const name = PseudonymSuggester.stripListMarker(line);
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
}

Container.register(
    PseudonymSuggester,
    () =>
        new PseudonymSuggester(
            Container.get(ModelConfigResolver),
            Container.get(ModelCache),
            Container.get(SystemDeviceStateReader),
            Container.get(PseudonymPrompt),
            Container.get(SymbolicNameChecker),
            Container.get(AppLogger),
        ),
);
