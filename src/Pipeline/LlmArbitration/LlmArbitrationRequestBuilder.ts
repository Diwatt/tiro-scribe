import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { CollationDeltaFormatter } from '../Collation/CollationDeltaFormatter';
import type { CollatedTranscript } from '../Collation/Value/CollatedTranscript';
import { LlmArbitrationClassifier } from './LlmArbitrationClassifier';
import { LlmArbitrationGrouper } from './LlmArbitrationGrouper';
import { LlmArbitrationCandidate } from './Value/LlmArbitrationCandidate';
import { LlmArbitrationCandidateIndex } from './Value/LlmArbitrationCandidateIndex';
import type { LlmArbitrationGroup } from './Value/LlmArbitrationGroup';
import { LlmArbitrationRequest } from './Value/LlmArbitrationRequest';
import { TurnTokenBudget } from './Value/TurnTokenBudget';

/**
 * LlmArbitrationRequestBuilder - the pure J4 inputs: it asks the classifier which
 * turns are uncertain, hands them to the grouper with the locale's token
 * budget, and assembles one request per group with the collation delta of its
 * own turns. The delta supports the prompt, it never classifies a turn.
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
        const candidates = this.getCandidatesOf(turns);
        if (candidates.length === 0) {
            return [];
        }
        const resolvedLocale = collated === null ? locale : collated.locale;
        const split = this.grouper.group(turns, candidates, new TurnTokenBudget(turns, resolvedLocale));

        return split.groups.map((group) => this.getRequestOf(turns, collated, resolvedLocale, group));
    }

    private getCandidatesOf(turns: readonly SpeechTurn[]): readonly LlmArbitrationCandidateIndex[] {
        const candidates: LlmArbitrationCandidateIndex[] = [];
        turns.forEach((turn, index) => {
            const motive = this.classifier.classify(turn);
            if (motive !== null) {
                candidates.push(new LlmArbitrationCandidateIndex(new LlmArbitrationCandidate(motive, turn), index));
            }
        });

        return candidates;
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
        turns: readonly SpeechTurn[],
        collated: CollatedTranscript | null,
        locale: string,
        group: LlmArbitrationGroup,
    ): LlmArbitrationRequest {
        const requestTurns = turns.slice(group.startIndex, group.endIndex + 1);

        return new LlmArbitrationRequest(
            group.candidates,
            this.getDeltaTextOf(collated, requestTurns),
            locale,
            requestTurns,
        );
    }
}

Container.register(
    LlmArbitrationRequestBuilder,
    () => new LlmArbitrationRequestBuilder(Container.get(LlmArbitrationClassifier), Container.get(LlmArbitrationGrouper)),
);
