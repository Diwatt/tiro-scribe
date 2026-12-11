import { Container } from '@/Core/Container';
import type { SummaryBlock } from '@/Entity/SummaryBlock';
import type { SummaryFact } from '@/Entity/SummaryFact';
import { SummaryTextKey } from './SummaryTextKey';

/**
 * EncounterSummaryComposer - assembles the encounter summary: the facts of
 * every block concatenated and deduplicated, the themes merged and capped. The
 * comparison rules live in SummaryTextKey, the model contract in the prompt.
 */
export class EncounterSummaryComposer {
    /** The prompt asks 5 themes and the model returns more: the code caps. */
    public static readonly MAX_THEMES = 6;

    /** One theme per significant-word set, in reading order, without a cap:
     * the one deduplication both the map reply and the reduce merge go through. */
    public deduplicateThemes(themes: readonly string[]): string[] {
        const unique: string[] = [];
        const seen = new Set<string>();
        for (const theme of themes) {
            const text = theme.trim();
            const key = SummaryTextKey.getThemeKeyOf(text);
            if (key === '' || seen.has(key)) {
                continue;
            }
            seen.add(key);
            unique.push(text);
        }

        return unique;
    }

    public mergeFacts(blocks: readonly SummaryBlock[]): SummaryFact[] {
        const facts: SummaryFact[] = [];
        const seen = new Set<string>();
        for (const block of blocks) {
            for (const fact of block.facts) {
                const key = SummaryTextKey.getSentenceKeyOf(fact.text);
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
        return this.normalizeThemes(blocks.flatMap((block) => block.themes));
    }

    /** The shape both the reduce answer and the deterministic fallback go
     * through: deduplicated, then capped. */
    public normalizeThemes(themes: readonly string[]): string[] {
        return this.deduplicateThemes(themes).slice(0, EncounterSummaryComposer.MAX_THEMES);
    }
}

Container.register(EncounterSummaryComposer, () => new EncounterSummaryComposer());
