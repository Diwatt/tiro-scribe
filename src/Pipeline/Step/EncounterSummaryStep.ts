import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterSummary } from '@/Entity/EncounterSummary';
import { StepKey } from '@/Entity/Value/StepKey';
import { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import type { Therapist } from '@/Entity/Therapist';
import { PipelineException } from '@/Exception';
import { type LlmModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { EncounterSummaryPlanner } from '../Summary/EncounterSummaryPlanner';
import { EncounterSummaryPrompt } from '../Summary/EncounterSummaryPrompt';
import type { SummaryBlockPlan } from '../Summary/Value/SummaryBlockPlan';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import type { Step } from './Step';

/**
 * EncounterSummaryStep - the clinical summary, one job per block (cursor = block
 * index); the job past the last block merges the block summaries, except on a
 * one-block encounter where the map output is already the whole summary.
 */
export class EncounterSummaryStep implements Step {
    /** The artifact identity of the summary: its prompt contract. The LLM is a
     * runtime choice (Gemma 4 E2B on 6-8 Go), so its own identity is persisted
     * per summary, never stamped here. */
    public static readonly CONTRACT_VERSION = 'encounter-summary@2.2.0';

    /** The bench peak of Gemma 4 E2B on the Pixel (2,69 GiB PSS) with headroom
     * for the tokenizer and the prompt buffers. */
    public static readonly LLM_ESTIMATED_RAM_BYTES = 2_900_000_000;
    /** The multi-block map returns short factual bullets and fits a smaller cap. */
    public static readonly MAP_MAX_NEW_TOKENS = 250;
    /** The single-pass summary and the merge keep the full prose budget. */
    public static readonly MAX_NEW_TOKENS = 400;
    /** The measured winner of the free-text bench: a grounded summary where 1.0
     * drifted into invention. */
    public static readonly TEMPERATURE = 0.3;
    public static readonly TOP_P = 0.95;
    public static readonly TOP_K = 64;
    /** One attempt plus the retry the spec allows on an empty reply. */
    public static readonly MAX_ATTEMPTS = 2;

    public readonly key = StepKey.EncounterSummary;
    public readonly dependsOn: readonly StepKey[] = [StepKey.SpeakerAttribution, StepKey.Prosody];
    public readonly cursorUnit = CursorUnit.BlockIndex;
    public readonly modelVersion = EncounterSummaryStep.CONTRACT_VERSION;
    public readonly isCoveredByExistingTranscription = false;
    public readonly isAudioRequired = false;
    /** The summary contracts this one replaces: the cited-facts schema, the
     * first free-text cuts and the bullet-map contracts up to prompt v7. */
    public readonly supersededVersions: readonly string[] = [
        'encounter-summary@1.0.0',
        'encounter-summary@1.1.0',
        'encounter-summary@2.0.0',
        'encounter-summary@2.1.0',
    ];
    public readonly requirements: StepRequirements = new StepRequirements({
        capabilities: [LlmRunner.CAPABILITY],
        estimatedRamBytes: EncounterSummaryStep.LLM_ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly planner: EncounterSummaryPlanner,
        private readonly prompt: EncounterSummaryPrompt,
        private readonly encounterRepository: EncounterRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly logger: AppLogger,
    ) {}

    public isEnabledFor(therapist: Therapist): boolean {
        return therapist.getIsSummaryPrepared();
    }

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

    /** A job exists while a block or the merge is left, once the transcription
     * holds turns and the LLM model is installed: no work is ever queued for a
     * model the device does not carry. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const plans = await this.getBlockPlansOf(encounterId);
        if (plans === null || plans.length === 0 || cursor > plans.length) {
            return false;
        }

        return this.modelConfigResolver.isInstalled(LlmRunner.CAPABILITY);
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

    /** One map call, retried once on an empty reply; a block that still comes
     * back empty persists empty with a warning rather than failing the whole
     * encounter summary. On a one-block encounter the block text is already the
     * final summary: the merge job never exists. */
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
        const block = await this.getBlockOf(encounter, models, plan, nbBlocks, signal);
        if (signal.aborted) {
            return plan.index; // aborted mid-generation: nothing persisted, the job resumes on this block
        }
        await this.encounterRepository.persistSummaryBlock(
            encounter.getUuid(),
            block,
            config.id,
            config.version,
            EncounterSummaryPrompt.VERSION,
        );
        if (nbBlocks === 1) {
            await this.encounterRepository.completeEncounterSummary(encounter.getUuid(), block.text);
        }
        this.logger.debug('[EncounterSummaryStep] block summarized', {
            block: plan.index,
            encounterUuid: encounter.getUuid(),
            nbCharacters: block.text.length,
            isOnlyBlock: nbBlocks === 1,
        });

        return plan.index + 1;
    }

    private async getBlockOf(
        encounter: Encounter,
        models: ReservedModels,
        plan: SummaryBlockPlan,
        nbBlocks: number,
        signal: AbortSignal,
    ): Promise<SummaryBlock> {
        const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
        const isSingleBlock = nbBlocks === 1;
        const system = isSingleBlock
            ? this.prompt.getSystemSinglePassSummaryPrompt(encounter.getLanguageTag())
            : this.prompt.getSystemMapSummaryPrompt(encounter.getLanguageTag());
        const maxNewTokens = isSingleBlock
            ? EncounterSummaryStep.MAX_NEW_TOKENS
            : EncounterSummaryStep.MAP_MAX_NEW_TOKENS;
        const user = this.prompt.formatBlockUser(plan);
        for (let attempt = 1; attempt <= EncounterSummaryStep.MAX_ATTEMPTS; attempt += 1) {
            if (signal.aborted) {
                return this.getEmptyBlockOf(plan);
            }
            const text = await this.generate(system, user, runner, maxNewTokens, signal);
            if (text !== '') {
                return new SummaryBlock(plan.index, plan.getStartTime(), plan.getEndTime(), text);
            }
            this.logger.warn('[EncounterSummaryStep] block reply empty', { attempt, block: plan.index });
        }
        this.logger.warn('[EncounterSummaryStep] block persisted empty', { block: plan.index });

        return this.getEmptyBlockOf(plan);
    }

    private getEmptyBlockOf(plan: SummaryBlockPlan): SummaryBlock {
        return new SummaryBlock(plan.index, plan.getStartTime(), plan.getEndTime(), '');
    }

    /** The merge call fuses the block summaries; a reply that stays empty after
     * its retry falls back to the block texts themselves, joined in reading
     * order. */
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
        const merged = await this.getMergedTextOf(encounter, summary, models, signal);
        if (merged === null) {
            return cursor; // aborted mid-generation: nothing persisted, the merge resumes
        }
        await this.encounterRepository.completeEncounterSummary(encounterId, merged);
        this.logger.debug('[EncounterSummaryStep] summary completed', {
            encounterUuid: encounterId,
            nbBlocks: summary.getBlocks().length,
            nbCharacters: merged.length,
        });

        return cursor + 1;
    }

    private async getMergedTextOf(
        encounter: Encounter,
        summary: EncounterSummary,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<string | null> {
        const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
        const system = this.prompt.getSystemReducePrompt(encounter.getLanguageTag());
        const user = this.prompt.formatReduceUser(summary.getBlocks());
        for (let attempt = 1; attempt <= EncounterSummaryStep.MAX_ATTEMPTS; attempt += 1) {
            if (signal.aborted) {
                return null;
            }
            const text = await this.generate(system, user, runner, EncounterSummaryStep.MAX_NEW_TOKENS, signal);
            if (signal.aborted) {
                return null;
            }
            if (text !== '') {
                return text;
            }
            this.logger.warn('[EncounterSummaryStep] reduce reply empty', { attempt });
        }
        this.logger.warn('[EncounterSummaryStep] reduce fell back to the block texts');

        return this.getFallbackTextOf(summary);
    }

    private getFallbackTextOf(summary: EncounterSummary): string {
        return summary
            .getBlocks()
            .map((block) => block.text.trim())
            .filter((text) => text !== '')
            .join('\n\n');
    }

    private async generate(
        system: string,
        user: string,
        runner: LlmRunner,
        maxNewTokens: number,
        signal: AbortSignal,
    ): Promise<string> {
        const tokens: string[] = [];
        const stopOnAbort = (): void => {
            runner.stop();
        };
        signal.addEventListener('abort', stopOnAbort, { once: true });
        try {
            const stats = await runner.generatePrompt(
                system,
                user,
                EncounterSummaryStep.getGenerationConfig(maxNewTokens),
                (token) => {
                    tokens.push(token);
                },
            );
            this.logger.debug('[EncounterSummaryStep] llm call', {
                promptTokens: stats.prefill.numTokens,
                outputTokens: stats.numTokens,
                prefillMs: stats.prefill.durationMs,
                decodeMs: stats.durationMs,
            });
        } finally {
            signal.removeEventListener('abort', stopOnAbort);
        }

        return tokens.join('').trim();
    }

    private static getGenerationConfig(maxNewTokens: number): llm.LLMGenerationConfig {
        return {
            enableThinking: false,
            maxNewTokens,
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
            Container.get(EncounterRepository),
            Container.get(ModelConfigResolver),
            Container.get(AppLogger),
        ),
);
