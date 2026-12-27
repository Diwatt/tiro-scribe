import type { llm } from 'react-native-executorch';
import { z } from 'zod';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Patient } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { LlmJsonReplyReader, type LlmModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { ModelCache, StepRequirements, SystemDeviceStateReader } from '@/Pipeline';
import { PseudonymPrompt } from './PseudonymPrompt';

/**
 * PseudonymSuggester - three symbolic pseudonyms for a new subject from its
 * first summary, local LLM only (capability `llm`, other models freed first);
 * any degradation returns an empty list, never a blocked screen.
 */
export class PseudonymSuggester {
    public static readonly RESERVATION_OWNER = 'pseudonym-suggester';
    public static readonly LLM_ESTIMATED_RAM_BYTES = 2_900_000_000;
    public static readonly NB_NAMES = 3;
    public static readonly MIN_WORDS = 2;
    public static readonly MAX_WORDS = 4;
    public static readonly MAX_NEW_TOKENS = 160;
    public static readonly TEMPERATURE = 0.8;
    public static readonly TOP_P = 0.95;
    public static readonly TOP_K = 64;
    private static readonly REPLY_SCHEMA = z
        .object({ names: z.array(z.string()).length(PseudonymSuggester.NB_NAMES) })
        .strict();

    public constructor(
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly modelCache: ModelCache,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly prompt: PseudonymPrompt,
        private readonly replyReader: LlmJsonReplyReader,
        private readonly logger: AppLogger,
    ) {}

    /** Returns three valid symbolic pseudonyms, or an empty list on any degradation. */
    public async suggest(summaryText: string): Promise<readonly string[]> {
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
                const reply = await this.generate(runner, summaryText);

                return this.parseNames(reply);
            } finally {
                this.modelCache.releaseReservations(PseudonymSuggester.RESERVATION_OWNER);
                await this.modelCache.freeUnreserved();
            }
        } catch (error: unknown) {
            this.logger.warn('[PseudonymSuggester] suggestion failed, continuing without proposals', {
                message: error instanceof Error ? error.message : String(error),
            });

            return [];
        }
    }

    private static createRequirements(): StepRequirements {
        return new StepRequirements({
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

    /** A candidate is a 2 to 4 word motif without digits; no word after the
     * first starts with an uppercase letter, where proper nouns would sit. */
    private static isSymbolicName(name: string): boolean {
        if (name.length === 0 || name.length > Patient.MEMORABLE_LABEL_MAX_LENGTH) {
            return false;
        }
        if (/\d/.test(name)) {
            return false;
        }
        const words = name.split(/\s+/);
        if (words.length < PseudonymSuggester.MIN_WORDS || words.length > PseudonymSuggester.MAX_WORDS) {
            return false;
        }

        return words.every((word, index) => index === 0 || !PseudonymSuggester.isUppercaseStart(word));
    }

    private static isUppercaseStart(word: string): boolean {
        const first = word.charAt(0);

        return first !== first.toLocaleLowerCase() && first === first.toLocaleUpperCase();
    }

    private async generate(runner: LlmRunner, summaryText: string): Promise<string> {
        const tokens: string[] = [];
        const stats = await runner.generatePrompt(
            this.prompt.getSystemPrompt(),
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

    private parseNames(reply: string): readonly string[] {
        for (const object of this.getReplyObjects(reply)) {
            const names = this.getValidNamesOf(object);
            if (names.length === PseudonymSuggester.NB_NAMES) {
                return names;
            }
        }

        return [];
    }

    private getReplyObjects(reply: string): unknown[] {
        if (reply === '') {
            return [];
        }
        try {
            return this.replyReader.readObjects(reply);
        } catch (error: unknown) {
            this.logger.debug('[PseudonymSuggester] unreadable reply', { message: ErrorMessage.describe(error) });

            return [];
        }
    }

    /** The reply's three distinct trimmed symbolic names, or an empty list when
     * the shape, a name or the distinctness rule fails. */
    private getValidNamesOf(object: unknown): readonly string[] {
        const parsed = PseudonymSuggester.REPLY_SCHEMA.safeParse(object);
        if (!parsed.success) {
            return [];
        }
        const names = parsed.data.names
            .map((name) => name.trim())
            .filter((name) => PseudonymSuggester.isSymbolicName(name));
        const unique = new Set(names);

        return unique.size === PseudonymSuggester.NB_NAMES ? [...unique] : [];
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
            Container.get(LlmJsonReplyReader),
            Container.get(AppLogger),
        ),
);
