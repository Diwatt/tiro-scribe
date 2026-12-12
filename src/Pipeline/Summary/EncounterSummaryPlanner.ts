import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { SummaryBlockPlan } from './Value/SummaryBlockPlan';

/**
 * EncounterSummaryPlanner - splits a transcript into the blocks the step sends
 * one call at a time: prompt budget first, ten minutes as the hard cap. Pure
 * and deterministic, so the cursor (a block index) resumes on the right block.
 */
export class EncounterSummaryPlanner {
    /** Measured on `podcast_16k` with the Gemma 4 tokenizer: 67 850 characters
     * of transcript tokenized to ~25 600 tokens. */
    public static readonly CHARS_PER_TOKEN = 2.6;
    /** The system instruction and the block header. */
    public static readonly PROMPT_OVERHEAD_TOKENS = 200;
    public static readonly PROMPT_TOKEN_BUDGET = 2_400;
    /** Characters of transcript one block may carry: the budget minus the
     * fixed part of the prompt, converted at the measured ratio. */
    public static readonly CHAR_BUDGET = Math.floor(
        (EncounterSummaryPlanner.PROMPT_TOKEN_BUDGET - EncounterSummaryPlanner.PROMPT_OVERHEAD_TOKENS) *
            EncounterSummaryPlanner.CHARS_PER_TOKEN,
    );
    /** Ten minutes: the cap the product spec sets, checked after the budget. */
    public static readonly BLOCK_MAX_DURATION_MS = 600_000;
    /** The `T: ` speaker label and the newline, approximated: only the ratio
     * matters. */
    private static readonly LINE_OVERHEAD_CHARS = 8;

    public plan(turns: readonly SpeechTurn[]): readonly SummaryBlockPlan[] {
        const blocks: SummaryBlockPlan[] = [];
        let current: SpeechTurn[] = [];
        let nbChars = 0;
        for (const turn of turns) {
            const isOverBudget = current.length > 0 && nbChars + this.getLineCostOf(turn) > EncounterSummaryPlanner.CHAR_BUDGET;
            const isOverTime =
                current.length > 0 &&
                turn.endTime - (current[0] as SpeechTurn).startTime > EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS;
            if (isOverBudget || isOverTime) {
                blocks.push(new SummaryBlockPlan(blocks.length, current));
                current = [];
                nbChars = 0;
            }
            current.push(turn);
            nbChars += this.getLineCostOf(turn);
        }
        if (current.length > 0) {
            blocks.push(new SummaryBlockPlan(blocks.length, current));
        }

        return blocks;
    }

    private getLineCostOf(turn: SpeechTurn): number {
        return turn.text.length + EncounterSummaryPlanner.LINE_OVERHEAD_CHARS;
    }
}

Container.register(EncounterSummaryPlanner, () => new EncounterSummaryPlanner());
