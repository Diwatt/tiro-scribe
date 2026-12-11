import { z } from 'zod';
import { Container } from '@/Core/Container';
import { SummaryBlock } from '@/Entity/SummaryBlock';
import { SummaryFact } from '@/Entity/SummaryFact';
import { LlmJsonReplyReader } from '@/InferenceModel';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';

/**
 * EncounterSummaryReplyParser - turns one raw answer into its block: resolves
 * the `[n]` citation against the planned turns, drops an invented number or an
 * uncited fact. The transport (prose, fence, split answer) is the reader's job.
 */
export class EncounterSummaryReplyParser {
    public static readonly schema = z.object({
        facts: z.array(z.string()).optional(),
        themes: z.array(z.string()).optional(),
    });

    public constructor(private readonly jsonReplyReader: LlmJsonReplyReader) {}

    /** The block the answer describes, null when no object at all parses. */
    public parse(raw: string, plan: SummaryBlockPlan): SummaryBlock | null {
        const payload = this.getMergedPayloadOf(raw);
        if (payload === null) {
            return null;
        }

        return new SummaryBlock(
            plan.index,
            plan.getStartTime(),
            plan.getEndTime(),
            EncounterSummaryReplyParser.getUniqueThemesOf(payload.themes),
            EncounterSummaryReplyParser.getResolvedFactsOf(payload.facts, plan),
        );
    }

    /** The merged themes of the reduce call, null when no object parses: the
     * step then falls back to the deterministic merge. */
    public parseThemes(raw: string): string[] | null {
        const payload = this.getMergedPayloadOf(raw);

        return payload === null ? null : EncounterSummaryReplyParser.getUniqueThemesOf(payload.themes);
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
        const text = `${item.slice(0, open)}${item.slice(close + 1)}`.replace(/\s+/g, ' ').trim();

        return { number, text };
    }

    /** The comparison key of two themes or two facts: case and spacing never
     * make two summaries of the same sentence. */
    private static normalize(text: string): string {
        return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
    }

    private static isNewKey(seen: Set<string>, text: string): boolean {
        const key = EncounterSummaryReplyParser.normalize(text);
        if (key === '' || seen.has(key)) {
            return false;
        }
        seen.add(key);

        return true;
    }

    private static getResolvedFactsOf(items: readonly string[], plan: SummaryBlockPlan): SummaryFact[] {
        const facts: SummaryFact[] = [];
        const seen = new Set<string>();
        for (const item of items) {
            const citation = EncounterSummaryReplyParser.getCitationOf(item);
            if (citation === null) {
                continue;
            }
            const turn = plan.getTurnAt(citation.number);
            if (turn === null || !EncounterSummaryReplyParser.isNewKey(seen, citation.text)) {
                continue;
            }
            facts.push(new SummaryFact(citation.text, turn.id, turn.startTime, turn.endTime, turn.speakerLabel));
        }

        return facts;
    }

    private static getUniqueThemesOf(themes: readonly string[]): string[] {
        const unique: string[] = [];
        const seen = new Set<string>();
        for (const theme of themes) {
            const text = theme.trim();
            if (EncounterSummaryReplyParser.isNewKey(seen, text)) {
                unique.push(text);
            }
        }

        return unique;
    }

    /** Every object of the answer, merged key by key: a reply split into a
     * themes object and a facts object reads as one payload. */
    private getMergedPayloadOf(raw: string): { facts: string[]; themes: string[] } | null {
        const themes: string[] = [];
        const facts: string[] = [];
        let hasPayload = false;
        for (const candidate of this.jsonReplyReader.readObjects(raw)) {
            const parsed = EncounterSummaryReplyParser.schema.safeParse(candidate);
            if (!parsed.success) {
                continue;
            }
            hasPayload = true;
            themes.push(...(parsed.data.themes ?? []));
            facts.push(...(parsed.data.facts ?? []));
        }

        return hasPayload ? { facts, themes } : null;
    }
}

Container.register(
    EncounterSummaryReplyParser,
    () => new EncounterSummaryReplyParser(Container.get(LlmJsonReplyReader)),
);
