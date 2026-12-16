import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { ProsodyTurn } from './Value/ProsodyTurn';

/** Pairs attributed speech turns with their persisted prosody rows, keeping turn order and dropping missing rows. */
export class ProsodyTurnMatcher {
    public match(turns: readonly SpeechTurn[], rows: readonly TurnProsodyMetrics[]): ProsodyTurn[] {
        const rowsByTurnId = new Map(rows.map((row) => [row.getTurnId(), row] as const));
        const prosodyTurns: ProsodyTurn[] = [];
        for (const turn of turns) {
            const row = rowsByTurnId.get(turn.id);
            if (row != null) {
                prosodyTurns.push(new ProsodyTurn(turn, row));
            }
        }

        return prosodyTurns;
    }
}

Container.register(ProsodyTurnMatcher, () => new ProsodyTurnMatcher());
