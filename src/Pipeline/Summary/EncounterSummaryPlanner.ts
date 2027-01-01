import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { EvenBlockSplitter } from './EvenBlockSplitter';
import { SpeakerLineAssembler } from './SpeakerLineAssembler';
import { SummaryBlockBudget } from './Value/SummaryBlockBudget';
import { SummaryBlockPlan } from './Value/SummaryBlockPlan';
import type { SpeakerTurnLine } from './Value/SpeakerTurnLine';

/**
 * EncounterSummaryPlanner - splits a transcript into the blocks the summary step
 * sends, within the block budget: the turns of one speaker are merged into one
 * prompt line first, then multi-block transcripts get near-equal blocks. Pure
 * and deterministic, so the block-index cursor resumes on the same block.
 */
export class EncounterSummaryPlanner {
    /** Measured on the French Run A2/ep02 transcripts with the Gemma 4 tokenizer. */
    public static readonly CHARS_PER_TOKEN = 3.1;
    /** The system instruction and the block header. */
    public static readonly PROMPT_OVERHEAD_TOKENS = 200;
    public static readonly PROMPT_TOKEN_BUDGET = 3_400;
    /** Characters of transcript one block may carry: the budget minus the
     * fixed part of the prompt, converted at the measured ratio. */
    public static readonly CHAR_BUDGET = Math.floor(
        (EncounterSummaryPlanner.PROMPT_TOKEN_BUDGET - EncounterSummaryPlanner.PROMPT_OVERHEAD_TOKENS) *
            EncounterSummaryPlanner.CHARS_PER_TOKEN,
    );
    /** Fifteen minutes: the cap checked after the budget. */
    public static readonly BLOCK_MAX_DURATION_MS = 900_000;
    /** The `T: ` speaker label and the newline of one merged line,
     * approximated: only the ratio matters. */
    private static readonly LINE_OVERHEAD_CHARS = 8;

    public constructor(private readonly lineAssembler: SpeakerLineAssembler) {}

    public plan(turns: readonly SpeechTurn[]): readonly SummaryBlockPlan[] {
        const budget = this.getBudget();
        const lines = this.lineAssembler.assemble(turns, budget);
        const prefixCosts = budget.getPrefixCosts(lines);
        const packedBlocks = this.packBlocks(lines, budget, prefixCosts);
        const blocks =
            packedBlocks.length <= 1
                ? packedBlocks
                : (this.balanceBlocks(lines, budget, prefixCosts, packedBlocks.length) ?? packedBlocks);

        return blocks.map((blockLines, index) => new SummaryBlockPlan(index, blockLines));
    }

    /** The packed block count again, with blocks of near-equal cost: every
     * block fits the budget and lands as close as possible to the mean cost.
     * Null when no split of that count fits (the packed split then stands). */
    private balanceBlocks(
        lines: readonly SpeakerTurnLine[],
        budget: SummaryBlockBudget,
        prefixCosts: readonly number[],
        nbBlocks: number,
    ): SpeakerTurnLine[][] | null {
        const cutIndices = new EvenBlockSplitter(lines, budget, prefixCosts, nbBlocks).getCutIndices();
        if (cutIndices === null) {
            return null;
        }

        return Array.from({ length: nbBlocks }, (_, index) => lines.slice(cutIndices[index], cutIndices[index + 1]));
    }

    private getBudget(): SummaryBlockBudget {
        return new SummaryBlockBudget(
            EncounterSummaryPlanner.CHAR_BUDGET,
            EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS,
            EncounterSummaryPlanner.LINE_OVERHEAD_CHARS,
        );
    }

    /** The fewest blocks the budget allows: each block grows until the next
     * line would break the character budget or the duration cap. */
    private packBlocks(
        lines: readonly SpeakerTurnLine[],
        budget: SummaryBlockBudget,
        prefixCosts: readonly number[],
    ): SpeakerTurnLine[][] {
        const blocks: SpeakerTurnLine[][] = [];
        let blockStart = 0;
        for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
            if (!budget.isRangeWithinLimits(lines, prefixCosts, blockStart, lineIndex + 1)) {
                blocks.push(lines.slice(blockStart, lineIndex));
                blockStart = lineIndex;
            }
        }
        if (blockStart < lines.length) {
            blocks.push(lines.slice(blockStart));
        }

        return blocks;
    }
}

Container.register(EncounterSummaryPlanner, () => new EncounterSummaryPlanner(Container.get(SpeakerLineAssembler)));
