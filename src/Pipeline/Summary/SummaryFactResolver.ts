import { Container } from '@/Core/Container';
import { SummaryFact } from '@/Entity/SummaryFact';
import { SummaryTextKey } from './SummaryTextKey';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';
import { SummaryResolvedFacts } from './Value/SummaryResolvedFacts';

/**
 * SummaryFactResolver - the `[n]` citation of a raw fact, resolved against the
 * planned block: the turn, its bounds and its speaker come from the transcript,
 * never from the model. It drops an invented number, an out-of-range turn, a
 * degenerate sentence and a repetition, and counts the rejections.
 */
export class SummaryFactResolver {
    /** A fact shorter than this carries no clinical content ("P", "Oui"). */
    public static readonly MIN_FACT_WORDS = 3;
    public static readonly MIN_FACT_CHARS = 12;
    /** The prompt example: a 2B sometimes answers with it instead of a fact. */
    private static readonly EXAMPLE_FACT_KEY = 'the patient sleeps badly';
    private static readonly SENTENCE_END = /[.!?…]+$/u;

    public resolve(items: readonly string[], plan: SummaryBlockPlan): SummaryResolvedFacts {
        const facts: SummaryFact[] = [];
        const seen = new Set<string>();
        let nbRejectedFacts = 0;
        for (const item of items) {
            const citation = SummaryFactResolver.getCitationOf(item);
            if (citation === null) {
                nbRejectedFacts += 1;
                continue;
            }
            const turn = plan.getTurnAt(citation.number);
            if (
                turn === null ||
                SummaryFactResolver.isExampleCopy(citation.text) ||
                !SummaryFactResolver.isSubstantial(citation.text)
            ) {
                nbRejectedFacts += 1;
                continue;
            }
            if (!SummaryFactResolver.isNewKey(seen, citation.text)) {
                continue; // the same sentence again: a duplicate, not a rejection
            }
            facts.push(new SummaryFact(citation.text, turn.id, turn.startTime, turn.endTime, turn.speakerLabel));
        }

        return new SummaryResolvedFacts(facts, nbRejectedFacts);
    }

    private static getCitationOf(item: string): { number: number; text: string } | null {
        const open = item.lastIndexOf('[');
        const close = item.lastIndexOf(']');
        if (open < 0 || close < open) {
            return null;
        }
        const number = Number.parseInt(item.slice(open + 1, close), 10);
        if (!Number.isInteger(number)) {
            return null;
        }
        const text = SummaryFactResolver.getTextWithoutSpeakerPrefixOf(
            `${item.slice(0, open)}${item.slice(close + 1)}`.replace(/\s+/g, ' ').trim(),
        );

        return { number, text };
    }

    /** A `P:` or `T:` prefix is a transcript artefact, not part of the fact. */
    private static getTextWithoutSpeakerPrefixOf(text: string): string {
        const initial = text.charAt(0).toLowerCase();
        if (initial !== 'p' && initial !== 't') {
            return text;
        }
        let index = 1;
        while (text.charAt(index) === ' ') {
            index += 1;
        }
        if (text.charAt(index) !== ':') {
            return text;
        }
        index += 1;
        while (text.charAt(index) === ' ') {
            index += 1;
        }

        return text.slice(index);
    }

    private static isExampleCopy(text: string): boolean {
        const key = SummaryTextKey.getSentenceKeyOf(text).replace(SummaryFactResolver.SENTENCE_END, '').trim();

        return key === SummaryFactResolver.EXAMPLE_FACT_KEY;
    }

    private static isNewKey(seen: Set<string>, text: string): boolean {
        const key = SummaryTextKey.getSentenceKeyOf(text);
        if (key === '' || seen.has(key)) {
            return false;
        }
        seen.add(key);

        return true;
    }

    private static isSubstantial(text: string): boolean {
        return (
            text.length >= SummaryFactResolver.MIN_FACT_CHARS &&
            text.split(/\s+/).length >= SummaryFactResolver.MIN_FACT_WORDS
        );
    }
}

Container.register(SummaryFactResolver, () => new SummaryFactResolver());
