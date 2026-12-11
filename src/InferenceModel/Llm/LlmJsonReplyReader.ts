import { Container } from '@/Core/Container';

/**
 * LlmJsonReplyReader - extracts every top-level JSON object from a model
 * answer: prose before or after it, a markdown fence and a reply split into two
 * objects all yield their objects. JSON.parse is the validator, so a brace
 * inside a quoted sentence never ends one.
 */
export class LlmJsonReplyReader {
    public readObjects(raw: string): unknown[] {
        const text = raw.trim();
        const objects: unknown[] = [];
        let start = text.indexOf('{');
        while (start >= 0) {
            const end = this.getObjectEndOf(text, start);
            if (end < 0) {
                start = text.indexOf('{', start + 1);
                continue;
            }
            objects.push(JSON.parse(text.slice(start, end + 1)));
            start = text.indexOf('{', end + 1);
        }

        return objects;
    }

    /** The first closing brace whose slice is valid JSON: a brace that belongs
     * to the content fails the parse and the scan keeps looking. */
    private getObjectEndOf(text: string, start: number): number {
        for (let end = text.indexOf('}', start); end >= 0; end = text.indexOf('}', end + 1)) {
            try {
                JSON.parse(text.slice(start, end + 1));

                return end;
            } catch {
                // the brace belongs to the content: keep looking
            }
        }

        return -1;
    }
}

Container.register(LlmJsonReplyReader, () => new LlmJsonReplyReader());
