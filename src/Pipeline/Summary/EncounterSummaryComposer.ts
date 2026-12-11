import { Container } from '@/Core/Container';
import type { SummaryBlock } from '@/Entity/SummaryBlock';
import type { SummaryFact } from '@/Entity/SummaryFact';

/**
 * EncounterSummaryComposer - assembles the encounter summary in code: facts
 * concatenated and deduplicated (a 2B copies turn numbers instead of citing a
 * block), themes merged deterministically when the reduce call fails.
 */
export class EncounterSummaryComposer {
    public mergeFacts(blocks: readonly SummaryBlock[]): SummaryFact[] {
        const facts: SummaryFact[] = [];
        const seen = new Set<string>();
        for (const block of blocks) {
            for (const fact of block.facts) {
                const key = EncounterSummaryComposer.getKeyOf(fact.text);
                if (key === '' || seen.has(key)) {
                    continue;
                }
                seen.add(key);
                facts.push(fact);
            }
        }

        return facts;
    }

    public mergeThemes(blocks: readonly SummaryBlock[]): string[] {
        const themes: string[] = [];
        const seen = new Set<string>();
        for (const block of blocks) {
            for (const theme of block.themes) {
                const text = theme.trim();
                const key = EncounterSummaryComposer.getKeyOf(text);
                if (key === '' || seen.has(key)) {
                    continue;
                }
                seen.add(key);
                themes.push(text);
            }
        }

        return themes;
    }

    /** The comparison key of two themes or two facts: case and spacing never
     * make two summaries of the same sentence. */
    private static getKeyOf(text: string): string {
        return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
    }
}

Container.register(EncounterSummaryComposer, () => new EncounterSummaryComposer());
