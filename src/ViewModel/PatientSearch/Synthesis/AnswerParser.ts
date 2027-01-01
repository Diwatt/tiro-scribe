import { Container } from '@/Core/Container';
import { AnswerSentence } from './Value/AnswerSentence';

/**
 * AnswerParser - the synthesis reply read back into sourced sentences: one
 * sentence per line, opening on the bracketed number of its source. A line
 * without that number is dropped, and only the first sentences are kept.
 */
export class AnswerParser {
    public static readonly MAX_SENTENCES = 3;
    private static readonly QUOTE_MARKS = ['"', "'", '«', '»', '“', '”', '`'];

    public parse(reply: string): readonly AnswerSentence[] {
        const sentences: AnswerSentence[] = [];
        for (const line of reply.split('\n')) {
            if (sentences.length === AnswerParser.MAX_SENTENCES) {
                break;
            }
            const sentence = AnswerParser.parseLine(line);
            if (sentence !== null) {
                sentences.push(sentence);
            }
        }

        return sentences;
    }

    private static parseLine(line: string): AnswerSentence | null {
        const trimmed = line.trim();
        if (!trimmed.startsWith('[')) {
            return null;
        }
        const closingIndex = trimmed.indexOf(']');
        if (closingIndex < 2) {
            return null;
        }
        const sourceNumber = Number(trimmed.slice(1, closingIndex));
        const text = AnswerParser.stripQuotes(trimmed.slice(closingIndex + 1));
        if (!Number.isInteger(sourceNumber) || sourceNumber < 1 || text === '') {
            return null;
        }

        return new AnswerSentence(text, sourceNumber);
    }

    private static stripQuotes(text: string): string {
        let cleaned = text.trim();
        while (cleaned !== '' && AnswerParser.QUOTE_MARKS.includes(cleaned.charAt(0))) {
            cleaned = cleaned.slice(1).trim();
        }
        while (cleaned !== '' && AnswerParser.QUOTE_MARKS.includes(cleaned.charAt(cleaned.length - 1))) {
            cleaned = cleaned.slice(0, -1).trim();
        }

        return cleaned;
    }
}

Container.register(AnswerParser, () => new AnswerParser());
