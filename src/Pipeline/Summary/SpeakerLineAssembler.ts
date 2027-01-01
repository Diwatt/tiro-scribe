import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SummaryBlockBudget } from './Value/SummaryBlockBudget';
import { SpeakerTurnLine } from './Value/SpeakerTurnLine';

/**
 * SpeakerLineAssembler - merges the consecutive turns of one speaker into the
 * lines the summary prompt reads: the wording is joined once, and a run starts
 * anew at a speaker change or before it would outgrow one block, so a block
 * cut always lands between original turns. Blank turns are left out.
 */
export class SpeakerLineAssembler {
    public assemble(turns: readonly SpeechTurn[], budget: SummaryBlockBudget): readonly SpeakerTurnLine[] {
        const lines: SpeakerTurnLine[] = [];
        let current: SpeechTurn[] = [];
        let currentChars = 0;
        for (const turn of turns) {
            const textLength = turn.text.trim().length;
            if (textLength === 0) {
                continue;
            }
            if (current.length > 0 && this.canJoinLine(current, currentChars, turn, textLength, budget)) {
                current.push(turn);
                currentChars += textLength + 1;
                continue;
            }
            if (current.length > 0) {
                lines.push(SpeakerLineAssembler.getLine(current));
            }
            current = [turn];
            currentChars = textLength;
        }
        if (current.length > 0) {
            lines.push(SpeakerLineAssembler.getLine(current));
        }

        return lines;
    }

    private static getLine(turns: readonly SpeechTurn[]): SpeakerTurnLine {
        return new SpeakerTurnLine(turns[0].speakerLabel, turns);
    }

    /** One more turn of the same speaker, still inside one block's characters and duration. */
    private canJoinLine(
        current: readonly SpeechTurn[],
        currentChars: number,
        turn: SpeechTurn,
        textLength: number,
        budget: SummaryBlockBudget,
    ): boolean {
        const first = current[0];
        if (turn.speakerLabel !== first.speakerLabel) {
            return false;
        }
        const lineChars = currentChars + 1 + textLength + budget.lineOverheadChars;

        return lineChars <= budget.maxChars && turn.endTime - first.startTime <= budget.maxDurationMs;
    }
}

Container.register(SpeakerLineAssembler, () => new SpeakerLineAssembler());
