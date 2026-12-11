import { z } from 'zod';
import { Container } from '@/Core/Container';
import { LlmJsonReplyReader } from '@/InferenceModel';
import { SummaryReplyPayload } from './Value/SummaryReplyPayload';

/**
 * SummaryReplyPayloadReader - the model contract of the summary reply: two
 * optional string arrays, merged from every top-level object the answer split
 * into. It validates, it never judges the content.
 */
export class SummaryReplyPayloadReader {
    public static readonly schema = z.object({
        facts: z.array(z.string()).optional(),
        themes: z.array(z.string()).optional(),
    });

    public constructor(private readonly jsonReplyReader: LlmJsonReplyReader) {}

    /** The payload of the answer, null when no object matches the contract. */
    public read(raw: string): SummaryReplyPayload | null {
        const themes: string[] = [];
        const facts: string[] = [];
        let hasPayload = false;
        for (const candidate of this.jsonReplyReader.readObjects(raw)) {
            const parsed = SummaryReplyPayloadReader.schema.safeParse(candidate);
            if (!parsed.success) {
                continue;
            }
            hasPayload = true;
            themes.push(...(parsed.data.themes ?? []));
            facts.push(...(parsed.data.facts ?? []));
        }

        return hasPayload ? new SummaryReplyPayload(themes, facts) : null;
    }
}

Container.register(SummaryReplyPayloadReader, () => new SummaryReplyPayloadReader(Container.get(LlmJsonReplyReader)));
