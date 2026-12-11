import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterSummary } from '@/Entity/EncounterSummary';
import { StepKey } from '@/Entity/StepKey';
import { SummaryBlock } from '@/Entity/SummaryBlock';
import { PipelineException } from '@/Exception';
import { LlmModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { EncounterSummaryComposer } from '../Summary/EncounterSummaryComposer';
import { EncounterSummaryPlanner } from '../Summary/EncounterSummaryPlanner';
import { EncounterSummaryPrompt } from '../Summary/EncounterSummaryPrompt';
import { EncounterSummaryReplyParser } from '../Summary/EncounterSummaryReplyParser';
import type { SummaryBlockPlan } from '../Summary/Value/SummaryBlockPlan';
import { SummaryParseResult } from '../Summary/Value/SummaryParseResult';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import type { Step } from './Step';

/**
 * EncounterSummaryStep - the clinical summary, one job per block (cursor = block
 * index); the job past the last block merges the themes and completes it.
 * Citations resolve against the block's turns, never against the model.
 */
export class EncounterSummaryStep implements Step {
    /** The artifact identity of the summary: its prompt contract. The LLM is a
     * runtime choice (Gemma 4 on 6-8 Go, Qwen 3 1.7B on 4 Go), so its own
     * identity is persisted per summary, never stamped here. */
    public static readonly CONTRACT_VERSION = 'encounter-summary@1.1.0';

    /** The bench peak of Gemma 4 E2B on the Pixel (2,69 GiB PSS) with headroom
     * for the tokenizer and the prompt buffers. */
    public static readonly LLM_ESTIMATED_RAM_BYTES = 2_900_000_000;
    public static readonly MAX_NEW_TOKENS = 400;
    public static readonly TEMPERATURE = 1;
    public static readonly TOP_P = 0.95;
    public static readonly TOP_K = 64;
    /** One attempt plus the retry the spec allows on a malformed reply. */
    public static readonly MAX_ATTEMPTS = 2;
    /** The prompt caps a theme at 12 words: a longer merged string is a
     * concatenation, not a merge, and the deterministic merge takes over. */
    public static readonly MAX_THEME_WORDS = 12;

    public readonly key = StepKey.EncounterSummary;
    public readonly dependsOn: readonly StepKey[] = [StepKey.SpeakerAttribution];
    public readonly cursorUnit = CursorUnit.BlockIndex;
    public readonly modelVersion = EncounterSummaryStep.CONTRACT_VERSION;
    public readonly isCoveredByExistingTranscription = false;
    /** The summary contract this one replaces: its blocks and reduce replay. */
    public readonly supersededVersions: readonly string[] = ['encounter-summary@1.0.0'];
    public readonly requirements: StepRequirements = new StepRequirements({
        capabilities: [LlmRunner.CAPABILITY],
        estimatedRamBytes: EncounterSummaryStep.LLM_ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly planner: EncounterSummaryPlanner,
        private readonly prompt: EncounterSummaryPrompt,
        private readonly replyParser: EncounterSummaryReplyParser,
        private readonly composer: EncounterSummaryComposer,
        private readonly encounterRepository: EncounterRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly logger: AppLogger,
    ) {}

    public async clearOutput(encounterId: string): Promise<void> {
        await this.encounterRepository.deleteEncounterSummary(encounterId);
    }

    public async getPersistedCursorOf(encounter: Encounter): Promise<number> {
        const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());

        return summary?.getCursor() ?? 0;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        const summary = await this.encounterRepository.findEncounterSummary(encounterId);

        return summary?.isSummarized() ?? false;
    }

    /** A job exists while a block or the reduce is left, once the transcription
     * holds turns and the LLM model is installed: no work is ever queued for a
     * model the device does not carry. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const plans = await this.getBlockPlansOf(encounterId);
        if (plans === null || plans.length === 0 || cursor > plans.length) {
            return false;
        }

        return this.modelConfigResolver.isInstalled(LlmRunner.CAPABILITY);
    }

    /** Nothing is held open across jobs: the model lifecycle belongs to the
     * throttle and the model cache. */
    public async releaseResources(): Promise<void> {
        // no resource to release: the reserved LLM leaves with the job
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything: the job persists nothing
        }
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            return cursor; // the encounter vanished under the item
        }
        const plans = await this.getBlockPlansOfEncounter(encounter);
        if (plans === null || plans.length === 0) {
            return cursor; // the transcription vanished or holds no turn
        }
        if (cursor < plans.length) {
            return this.summarizeBlock(encounter, plans[cursor] as SummaryBlockPlan, plans.length, models, signal);
        }
        if (cursor === plans.length) {
            return this.reduceSummary(encounter, cursor, models, signal);
        }

        return cursor;
    }

    private async getBlockPlansOf(encounterId: string): Promise<readonly SummaryBlockPlan[] | null> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter === null ? null : this.getBlockPlansOfEncounter(encounter);
    }

    private async getBlockPlansOfEncounter(encounter: Encounter): Promise<readonly SummaryBlockPlan[] | null> {
        const transcription = await this.encounterRepository.findTranscription(encounter);

        return transcription === null ? null : this.planner.plan(transcription.getSpeechTurns());
    }

    private async summarizeBlock(
        encounter: Encounter,
        plan: SummaryBlockPlan,
        nbBlocks: number,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        const config = await this.modelConfigResolver.findInstalled(LlmRunner.CAPABILITY);
        if (config === null) {
            throw new PipelineException('The encounter summary holds no installed llm model for the reserved job');
        }
        const parsed = this.getParsedBlockOf(encounter, models, plan, nbBlocks, signal);
        await this.encounterRepository.persistSummaryBlock(
            encounter.getUuid(),
            parsed.block,
            config.id,
            config.version,
            EncounterSummaryPrompt.VERSION,
        );
        this.logger.debug('[EncounterSummaryStep] block summarized', {
            block: plan.index,
            encounterUuid: encounter.getUuid(),
            nbThemes: parsed.block.themes.length,
            nbFacts: parsed.block.facts.length,
            nbRejectedFacts: parsed.nbRejectedFacts,
        });

        return plan.index + 1;
    }

    private async reduceSummary(
        encounter: Encounter,
        cursor: number,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        const encounterId = encounter.getUuid();
        const summary = await this.encounterRepository.findEncounterSummary(encounterId);
        if (summary === null) {
            throw new PipelineException(`The encounter summary found no block to merge for encounter ${encounterId}`);
        }
        const themes = this.getMergedThemesOf(encounter, summary, models, signal);
        const facts = this.composer.mergeFacts(summary.getBlocks());
        await this.encounterRepository.completeEncounterSummary(encounterId, themes, facts);
        this.logger.debug('[EncounterSummaryStep] summary completed', {
            encounterUuid: encounterId,
            nbBlocks: summary.getBlocks().length,
            nbThemes: themes.length,
            nbFacts: facts.length,
        });

        return cursor + 1;
    }

    /** One map call, retried once on a malformed reply; a block that still does
     * not parse persists empty with a warning rather than failing the whole
     * encounter summary. */
    private getParsedBlockOf(
        encounter: Encounter,
        models: ReservedModels,
        plan: SummaryBlockPlan,
        nbBlocks: number,
        signal: AbortSignal,
    ): SummaryParseResult {
        const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
        const system = this.prompt.getSystemSummaryPrompt(encounter.getLanguageTag());
        const user = this.prompt.formatBlockUser(plan, nbBlocks);
        for (let attempt = 1; attempt <= EncounterSummaryStep.MAX_ATTEMPTS; attempt += 1) {
            if (signal.aborted) {
                return new SummaryParseResult(this.getEmptyBlockOf(plan), 0);
            }
            const reply = this.generate(system, user, runner);
            const parsed = this.replyParser.parse(reply, plan);
            if (parsed !== null) {
                return parsed;
            }
            this.logger.warn('[EncounterSummaryStep] block reply did not parse', {
                attempt,
                block: plan.index,
            });
        }
        this.logger.warn('[EncounterSummaryStep] block persisted empty', { block: plan.index });

        return new SummaryParseResult(this.getEmptyBlockOf(plan), 0);
    }

    private getEmptyBlockOf(plan: SummaryBlockPlan): SummaryBlock {
        return new SummaryBlock(plan.index, plan.getStartTime(), plan.getEndTime(), [], []);
    }

    /** The reduce call merges the themes only: the facts are assembled in code,
     * and a failed merge falls back to the deterministic deduplication. */
    private getMergedThemesOf(
        encounter: Encounter,
        summary: EncounterSummary,
        models: ReservedModels,
        signal: AbortSignal,
    ): string[] {
        if (signal.aborted) {
            return this.composer.mergeThemes(summary.getBlocks());
        }
        const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
        const system = this.prompt.getSystemReducePrompt(encounter.getLanguageTag());
        const user = this.prompt.formatReduceUser(summary.getBlocks());
        for (let attempt = 1; attempt <= EncounterSummaryStep.MAX_ATTEMPTS; attempt += 1) {
            const reply = this.generate(system, user, runner);
            const themes = this.replyParser.parseThemes(reply);
            if (themes !== null && themes.length > 0 && this.isEveryThemeShort(themes)) {
                return this.composer.normalizeThemes(themes);
            }
            this.logger.warn('[EncounterSummaryStep] reduce reply rejected', {
                attempt,
                reason: themes === null ? 'unparsed' : themes.length === 0 ? 'no theme' : 'theme too long',
            });
        }

        return this.composer.mergeThemes(summary.getBlocks());
    }

    private isEveryThemeShort(themes: readonly string[]): boolean {
        return themes.every(
            (theme) => theme.trim().split(/\s+/).length <= EncounterSummaryStep.MAX_THEME_WORDS,
        );
    }

    private generate(system: string, user: string, runner: LlmRunner): string {
        const tokens: string[] = [];
        const stats = runner.generatePrompt(system, user, EncounterSummaryStep.getGenerationConfig(), (token) => {
            tokens.push(token);
        });
        this.logger.debug('[EncounterSummaryStep] llm call', {
            promptTokens: stats.prefill.numTokens,
            outputTokens: stats.numTokens,
            prefillMs: stats.prefill.durationMs,
            decodeMs: stats.durationMs,
        });

        return tokens.join('');
    }

    private static getGenerationConfig(): llm.LLMGenerationConfig {
        return {
            enableThinking: false,
            maxNewTokens: EncounterSummaryStep.MAX_NEW_TOKENS,
            temperature: EncounterSummaryStep.TEMPERATURE,
            topK: EncounterSummaryStep.TOP_K,
            topP: EncounterSummaryStep.TOP_P,
        };
    }
}

Container.register(
    EncounterSummaryStep,
    () =>
        new EncounterSummaryStep(
            Container.get(EncounterSummaryPlanner),
            Container.get(EncounterSummaryPrompt),
            Container.get(EncounterSummaryReplyParser),
            Container.get(EncounterSummaryComposer),
            Container.get(EncounterRepository),
            Container.get(ModelConfigResolver),
            Container.get(AppLogger),
        ),
);
