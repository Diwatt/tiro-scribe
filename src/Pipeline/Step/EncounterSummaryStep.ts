import { Segmenter } from '@formatjs/intl-segmenter';
import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterSummary } from '@/Entity/EncounterSummary';
import type { Therapist } from '@/Entity/Therapist';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { StepKey } from '@/Entity/Value/StepKey';
import { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import { PipelineException } from '@/Exception';
import { type LlmModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { LlmProbe, LlmProbePhase } from '../ModelLoading/LlmProbe';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import { PseudonymSuggester } from '../Naming/PseudonymSuggester';
import { EncounterSummaryPlanner } from '../Summary/EncounterSummaryPlanner';
import { EncounterSummaryPrompt } from '../Summary/EncounterSummaryPrompt';
import type { SummaryBlockPlan } from '../Summary/Value/SummaryBlockPlan';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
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
    public static readonly CONTRACT_VERSION = 'encounter-summary@2.3.0';

    /** The bench peak of Gemma 4 E2B on the Pixel (2,69 GiB PSS) with headroom
     * for the tokenizer and the prompt buffers. */
    public static readonly LLM_ESTIMATED_RAM_BYTES = 2_900_000_000;
    /** The map asks for a 40-60 word paragraph: 180 tokens give comfortable
     * headroom so the cap stays a loop guard, never a sentence cutter. */
    public static readonly MAP_MAX_NEW_TOKENS = 180;
    /** The single-pass summary and the merge target 60-100 words: 280 tokens
     * let prompt v9 carry the concision while the cap stays an anti-loop guard. */
    public static readonly MAX_NEW_TOKENS = 280;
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
     * first free-text cuts, the bullet-map contracts and the verbose v8 prompt. */
    public readonly supersededVersions: readonly string[] = [
        'encounter-summary@1.0.0',
        'encounter-summary@1.1.0',
        'encounter-summary@2.0.0',
        'encounter-summary@2.1.0',
        'encounter-summary@2.2.0',
    ];
    public readonly requirements: StepDemand = new StepDemand({
        capabilities: [LlmRunner.CAPABILITY],
        estimatedRamBytes: EncounterSummaryStep.LLM_ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly planner: EncounterSummaryPlanner,
        private readonly prompt: EncounterSummaryPrompt,
        private readonly encounterRepository: EncounterRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly pseudonymSuggester: PseudonymSuggester,
        private readonly probe: LlmProbe,
        private readonly logger: AppLogger,
    ) {}

    public isEnabledFor(therapist: Therapist): boolean {
        return therapist.getIsSummaryPrepared();
    }

    public async clearOutput(encounterId: string): Promise<void> {
        await this.encounterRepository.deleteEncounterSummary(encounterId);
    }

    public async getPersistedCursor(encounter: Encounter): Promise<number> {
        const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());

        return summary?.getCursor() ?? 0;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        const summary = await this.encounterRepository.findEncounterSummary(encounterId);

        return summary?.isSummarized() ?? false;
    }

    /** A job exists while a block or the merge is left; the model check reads
     * the local entry only, the queue never waits on the network. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const plans = await this.getBlockPlans(encounterId);
        if (plans === null || plans.length === 0 || cursor > plans.length) {
            return false;
        }

        return (await this.modelConfigResolver.findInstalled(LlmRunner.CAPABILITY)) !== null;
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModelCollection,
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

    private async getBlockPlans(encounterId: string): Promise<readonly SummaryBlockPlan[] | null> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter === null ? null : this.getBlockPlansOfEncounter(encounter);
    }

    private async getBlockPlansOfEncounter(encounter: Encounter): Promise<readonly SummaryBlockPlan[] | null> {
        const transcription = await this.encounterRepository.findTranscription(encounter);

        return transcription === null ? null : this.planner.plan(transcription.getSpeechTurns());
    }

    /** One map call, retried once on an empty reply; a block still empty persists
     * empty with a warning. On a one-block encounter the block text is the summary. */
    private async summarizeBlock(
        encounter: Encounter,
        plan: SummaryBlockPlan,
        nbBlocks: number,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        const config = await this.modelConfigResolver.findInstalled(LlmRunner.CAPABILITY);
        if (config === null) {
            throw new PipelineException('The encounter summary holds no installed llm model for the reserved job');
        }
        const block = await this.getBlock(encounter, models, plan, nbBlocks, signal);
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
            await this.persistPseudonymProposals(encounter, block.text, models, signal);
        }
        this.logger.debug('[EncounterSummaryStep] block summarized', {
            block: plan.index,
            encounterUuid: encounter.getUuid(),
            nbCharacters: block.text.length,
            isOnlyBlock: nbBlocks === 1,
        });

        return plan.index + 1;
    }

    private async getBlock(
        encounter: Encounter,
        models: ReservedModelCollection,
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
        const phase = isSingleBlock ? LlmProbePhase.SinglePass : LlmProbePhase.Map;
        const user = this.prompt.formatBlockUser(plan);
        for (let attempt = 1; attempt <= EncounterSummaryStep.MAX_ATTEMPTS; attempt += 1) {
            if (signal.aborted) {
                return this.getEmptyBlock(plan);
            }
            const text = await this.generate(
                system,
                user,
                runner,
                maxNewTokens,
                phase,
                encounter.getLanguageTag(),
                signal,
            );
            if (signal.aborted) {
                return this.getEmptyBlock(plan);
            }
            if (text !== '') {
                return new SummaryBlock(plan.index, plan.getStartTime(), plan.getEndTime(), text);
            }
            this.logger.warn('[EncounterSummaryStep] block reply empty', { attempt, block: plan.index });
        }
        this.logger.warn('[EncounterSummaryStep] block persisted empty', { block: plan.index });

        return this.getEmptyBlock(plan);
    }

    private getEmptyBlock(plan: SummaryBlockPlan): SummaryBlock {
        return new SummaryBlock(plan.index, plan.getStartTime(), plan.getEndTime(), '');
    }

    /** The merge call fuses the block summaries; a reply that stays empty after
     * its retry falls back to the block texts themselves, joined in reading
     * order. */
    private async reduceSummary(
        encounter: Encounter,
        cursor: number,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        const encounterId = encounter.getUuid();
        const summary = await this.encounterRepository.findEncounterSummary(encounterId);
        if (summary === null) {
            throw new PipelineException(`The encounter summary found no block to merge for encounter ${encounterId}`);
        }
        const merged = await this.getMergedText(encounter, summary, models, signal);
        if (merged === null) {
            return cursor; // aborted mid-generation: nothing persisted, the merge resumes
        }
        await this.encounterRepository.completeEncounterSummary(encounterId, merged);
        await this.persistPseudonymProposals(encounter, merged, models, signal);
        this.logger.debug('[EncounterSummaryStep] summary completed', {
            encounterUuid: encounterId,
            nbBlocks: summary.getBlocks().length,
            nbCharacters: merged.length,
        });

        return cursor + 1;
    }

    private async getMergedText(
        encounter: Encounter,
        summary: EncounterSummary,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<string | null> {
        const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
        const system = this.prompt.getSystemReducePrompt(encounter.getLanguageTag());
        const user = this.prompt.formatReduceUser(summary.getBlocks());
        for (let attempt = 1; attempt <= EncounterSummaryStep.MAX_ATTEMPTS; attempt += 1) {
            if (signal.aborted) {
                return null;
            }
            const text = await this.generate(
                system,
                user,
                runner,
                EncounterSummaryStep.MAX_NEW_TOKENS,
                LlmProbePhase.Reduce,
                encounter.getLanguageTag(),
                signal,
            );
            if (signal.aborted) {
                return null;
            }
            if (text !== '') {
                return text;
            }
            this.logger.warn('[EncounterSummaryStep] reduce reply empty', { attempt });
        }
        this.logger.warn('[EncounterSummaryStep] reduce fell back to the block texts');

        return this.getFallbackText(summary);
    }

    /** The subject-name proposals follow the completed summary in its own job:
     * the reserved LLM is already loaded, so the naming screen never has to
     * load a model when it opens. */
    private async persistPseudonymProposals(
        encounter: Encounter,
        summaryText: string,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<void> {
        if (signal.aborted) {
            return;
        }
        const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
        const proposals = await this.pseudonymSuggester.suggestOnRunner(
            runner,
            summaryText,
            encounter.getLanguageTag(),
            signal,
        );
        if (signal.aborted || proposals.length === 0) {
            return;
        }
        await this.encounterRepository.persistSummaryPseudonymProposals(encounter.getUuid(), proposals);
    }

    private getFallbackText(summary: EncounterSummary): string {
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
        phase: LlmProbePhase,
        languageTag: string | null,
        signal: AbortSignal,
    ): Promise<string> {
        const tokens: string[] = [];
        const stopOnAbort = (): void => {
            runner.stop();
        };
        signal.addEventListener('abort', stopOnAbort, { once: true });
        let nbGeneratedTokens = 0;
        try {
            const stats = await runner.generatePrompt(
                system,
                user,
                EncounterSummaryStep.getGenerationConfig(maxNewTokens),
                (token) => {
                    tokens.push(token);
                },
            );
            nbGeneratedTokens = stats.numTokens;
            this.probe.logGeneration(phase, stats, maxNewTokens);
            this.logger.debug('[EncounterSummaryStep] llm call', {
                promptTokens: stats.prefill.numTokens,
                outputTokens: stats.numTokens,
                prefillMs: stats.prefill.durationMs,
                decodeMs: stats.durationMs,
            });
        } finally {
            signal.removeEventListener('abort', stopOnAbort);
        }
        const text = tokens.join('').trim();
        if (nbGeneratedTokens < maxNewTokens) {
            return text;
        }

        return EncounterSummaryStep.trimSentenceCutAtCeiling(text, languageTag);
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

    /** A reply that reached the token ceiling may stop mid-sentence: the sentence
     * segmenter drops the last segment, and a lone one becomes empty to retry. */
    private static trimSentenceCutAtCeiling(text: string, languageTag: string | null): string {
        const segmenter = new Segmenter(languageTag ?? undefined, { granularity: 'sentence' });
        const segments = [...segmenter.segment(text)].map((segment) => segment.segment);
        if (segments.length < 2) {
            return '';
        }

        return segments
            .slice(0, segments.length - 1)
            .join('')
            .trim();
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
            Container.get(PseudonymSuggester),
            Container.get(LlmProbe),
            Container.get(AppLogger),
        ),
);
