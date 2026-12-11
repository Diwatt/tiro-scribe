import { Container } from '@/Core/Container';
import { SummaryFact } from '@/Entity/SummaryFact';
import { SummaryTextKey } from './SummaryTextKey';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';
import { SummaryCitation } from './Value/SummaryCitation';
import { SummaryResolvedFacts } from './Value/SummaryResolvedFacts';

/**
 * SummaryFactResolver - resolves the citation of a raw fact against the planned
 * block: the turn, its bounds and its speaker come from the transcript, never
 * from the model. It drops an invented number, an out-of-range turn, a
 * degenerate sentence or an example copy, and counts the rejections.
 */
export class SummaryFactResolver {
    /** A fact shorter than this carries no clinical content ("P", "Oui"). */
    public static readonly MIN_FACT_WORDS = 3;
    public static readonly MIN_FACT_CHARS = 12;
    /** The prompt example: a 2B sometimes answers with it instead of a fact. */
    private static readonly EXAMPLE_FACT_KEY = 'the patient sleeps badly';

    public resolve(items: readonly string[], plan: SummaryBlockPlan): SummaryResolvedFacts {
        const facts: SummaryFact[] = [];
        const seen = new Set<string>();
        let nbRejectedFacts = 0;
        for (const item of items) {
            const citation = SummaryCitation.fromItem(item);
            if (citation === null) {
                nbRejectedFacts += 1;
                continue;
            }
            const turn = plan.getTurnAt(citation.number);
            if (turn === null || SummaryFactResolver.isRejected(citation.text)) {
                nbRejectedFacts += 1;
                continue;
            }
            if (!SummaryFactResolver.isFirstKey(seen, citation.text)) {
                continue; // the same sentence again: a duplicate, not a rejection
            }
            facts.push(new SummaryFact(citation.text, turn.id, turn.startTime, turn.endTime, turn.speakerLabel));
        }

        return new SummaryResolvedFacts(facts, nbRejectedFacts);
    }

    private static isExampleCopy(text: string): boolean {
        return SummaryTextKey.getSentenceKeyOf(text) === SummaryFactResolver.EXAMPLE_FACT_KEY;
    }

    private static isFirstKey(seen: Set<string>, text: string): boolean {
        const key = SummaryTextKey.getSentenceKeyOf(text);
        if (key === '' || seen.has(key)) {
            return false;
        }
        seen.add(key);

        return true;
    }

    /** The prompt example copied back, or a sentence too short to carry content. */
    private static isRejected(text: string): boolean {
        return SummaryFactResolver.isExampleCopy(text) || !SummaryFactResolver.isSubstantial(text);
    }

    private static isSubstantial(text: string): boolean {
        return (
            text.length >= SummaryFactResolver.MIN_FACT_CHARS &&
            text.split(/\s+/).length >= SummaryFactResolver.MIN_FACT_WORDS
        );
    }
}

Container.register(SummaryFactResolver, () => new SummaryFactResolver());
