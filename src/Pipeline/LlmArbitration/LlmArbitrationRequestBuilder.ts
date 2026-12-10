import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { CollationDeltaFormatter } from '../Collation/CollationDeltaFormatter';
import type { CollatedTranscript } from '../Collation/Value/CollatedTranscript';
import { LlmArbitrationClassifier } from './LlmArbitrationClassifier';
import { LlmArbitrationGrouper } from './LlmArbitrationGrouper';
import type { LlmArbitrationGroup } from './Value/LlmArbitrationGroup';
import { LlmArbitrationRequest } from './Value/LlmArbitrationRequest';
import { LlmArbitrationTurn } from './Value/LlmArbitrationTurn';
import { TurnTokenBudget } from './Value/TurnTokenBudget';

/**
 * LlmArbitrationRequestBuilder - the pure J4 inputs: it asks the classifier why
 * each turn may need a decision, hands the whole transcript to the grouper with
 * the locale's token budget, and assembles one request per group with the
 * collation delta of its own turns. The delta supports the prompt, it never
 * classifies a turn.
 */
export class LlmArbitrationRequestBuilder {
    public constructor(
        private readonly classifier: LlmArbitrationClassifier,
        private readonly grouper: LlmArbitrationGrouper,
    ) {}

    public build(
        turns: readonly SpeechTurn[],
        collated: CollatedTranscript | null,
        locale: string,
    ): readonly LlmArbitrationRequest[] {
        if (turns.length === 0) {
            return [];
        }
        const resolvedLocale = collated === null ? locale : collated.locale;
        const arbitrationTurns = this.getArbitrationTurnsOf(turns);
        const split = this.grouper.group(arbitrationTurns, new TurnTokenBudget(turns, resolvedLocale));

        return split.groups.map((group) => this.getRequestOf(collated, resolvedLocale, group));
    }

    private getArbitrationTurnsOf(turns: readonly SpeechTurn[]): readonly LlmArbitrationTurn[] {
        return turns.map((turn) => new LlmArbitrationTurn(turn, this.classifier.classify(turn)));
    }

    /** The collation delta restricted to the request's turns: the formatter never
     * sees a turn the request does not carry. */
    private getDeltaTextOf(collated: CollatedTranscript | null, requestTurns: readonly SpeechTurn[]): string | null {
        if (collated === null) {
            return null;
        }
        const requestIds = new Set(requestTurns.map((turn) => turn.id));
        const restricted = collated.restrictTo(requestIds);

        return restricted.turns.length === 0 ? null : CollationDeltaFormatter.getTextOf(restricted);
    }

    private getRequestOf(
        collated: CollatedTranscript | null,
        locale: string,
        group: LlmArbitrationGroup,
    ): LlmArbitrationRequest {
        const requestTurns = group.turns.map((arbitrationTurn) => arbitrationTurn.turn);

        return new LlmArbitrationRequest(group.turns, this.getDeltaTextOf(collated, requestTurns), locale);
    }
}

Container.register(
    LlmArbitrationRequestBuilder,
    () => new LlmArbitrationRequestBuilder(Container.get(LlmArbitrationClassifier), Container.get(LlmArbitrationGrouper)),
);
