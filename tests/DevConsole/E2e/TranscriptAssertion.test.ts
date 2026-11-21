import { TranscriptAssertion } from '@/DevConsole/E2e/TranscriptAssertion';
import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { WindowText } from '@/DevConsole/E2e/WindowText';

const expected = [
    new WindowText(1, 'Hello there. General greeting.'),
    new WindowText(2, 'Second window text.'),
    new WindowText(3, 'Third window text.'),
];

const findAssertion = (assertions: readonly AssertionResult[], name: string): AssertionResult => {
    const assertion = assertions.find((candidate) => candidate.name === name);
    if (assertion == null) {
        throw new Error(`assertion ${name} missing`);
    }

    return assertion;
};

describe(TranscriptAssertion, () => {
    it('passes when every window text matches the golden one, whitespace apart', () => {
        const actual = [
            new WindowText(1, 'Hello  there.\nGeneral greeting.'),
            new WindowText(2, ' Second window text. '),
            new WindowText(3, 'Third window text.'),
        ];

        const assertions = new TranscriptAssertion(expected, actual).evaluate();

        expect(assertions[0].isPassed).toBe(true);
        expect(assertions[0].detail).toContain('all 3 window texts match');
    });

    it('names the mismatching window and its text in the detail', () => {
        const actual = [
            new WindowText(1, 'Hello there. General greeting.'),
            new WindowText(2, 'Something else entirely.'),
            new WindowText(3, 'Third window text.'),
        ];

        const assertions = new TranscriptAssertion(expected, actual).evaluate();

        expect(assertions[0].isPassed).toBe(false);
        expect(assertions[0].detail).toContain('w2');
        expect(assertions[0].detail).toContain('Something else entirely.');
    });

    it('flags a window the run lost and a window it invented', () => {
        const lost = [new WindowText(1, 'Hello there. General greeting.'), new WindowText(3, 'Third window text.')];

        const lostAssertions = new TranscriptAssertion(expected, lost).evaluate();
        const inventedAssertions = new TranscriptAssertion(expected.slice(0, 2), [
            new WindowText(1, 'Hello there. General greeting.'),
            new WindowText(2, 'Second window text.'),
            new WindowText(9, 'A window nobody expected.'),
        ]).evaluate();

        expect(findAssertion(lostAssertions, 'transcriptText').detail).toContain('w2: missing from the run');
        expect(findAssertion(inventedAssertions, 'transcriptText').detail).toContain('w9: unexpected window');
    });

    it('truncates a quoted text longer than 80 characters', () => {
        const longText = 'word '.repeat(30).trim();

        const assertions = new TranscriptAssertion([new WindowText(1, 'short')], [new WindowText(1, longText)]).evaluate();

        expect(assertions[0].detail).toContain(`${longText.slice(0, 77)}...`);
        expect(assertions[0].detail).not.toContain(longText);
    });
});
