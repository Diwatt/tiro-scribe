import { Container } from '@/Core/Container';
import { SummaryBlock } from '@/Entity/SummaryBlock';
import { EncounterSummaryComposer } from './EncounterSummaryComposer';
import { SummaryFactResolver } from './SummaryFactResolver';
import { SummaryReplyPayloadReader } from './SummaryReplyPayloadReader';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';
import { SummaryParseResult } from './Value/SummaryParseResult';

/**
 * EncounterSummaryReplyParser - what one answer produces for the summary: the
 * block of a map call, the themes of the reduce call. It composes the payload
 * reader and the fact resolver; it owns no rule of its own.
 */
export class EncounterSummaryReplyParser {
    public constructor(
        private readonly payloadReader: SummaryReplyPayloadReader,
        private readonly factResolver: SummaryFactResolver,
        private readonly composer: EncounterSummaryComposer,
    ) {}

    /** The block the answer describes, null when no object at all reads. */
    public parse(raw: string, plan: SummaryBlockPlan): SummaryParseResult | null {
        const payload = this.payloadReader.read(raw);
        if (payload === null) {
            return null;
        }
        const resolved = this.factResolver.resolve(payload.facts, plan);

        return new SummaryParseResult(
            new SummaryBlock(
                plan.index,
                plan.getStartTime(),
                plan.getEndTime(),
                this.composer.deduplicateThemes(payload.themes),
                resolved.facts,
            ),
            resolved.nbRejectedFacts,
        );
    }

    /** The merged themes of the reduce call, null when no object reads: the step
     * then falls back to the deterministic merge. */
    public parseThemes(raw: string): string[] | null {
        const payload = this.payloadReader.read(raw);

        return payload === null ? null : this.composer.deduplicateThemes(payload.themes);
    }
}

Container.register(
    EncounterSummaryReplyParser,
    () =>
        new EncounterSummaryReplyParser(
            Container.get(SummaryReplyPayloadReader),
            Container.get(SummaryFactResolver),
            Container.get(EncounterSummaryComposer),
        ),
);
