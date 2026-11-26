import { TranscriptAssertion } from '@/DevConsole/E2e/TranscriptAssertion';
import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { SegmentText } from '@/DevConsole/E2e/SegmentText';

const expected = [
    new SegmentText(1, 'Hello there. General greeting.'),
    new SegmentText(2, 'Second segment text.'),
    new SegmentText(3, 'Third segment text.'),
];

const findAssertion = (assertions: readonly AssertionResult[], name: string): AssertionResult => {
    const assertion = assertions.find((candidate) => candidate.name === name);
    if (assertion == null) {
        throw new Error(`assertion ${name} missing`);
    }

    return assertion;
};

describe(TranscriptAssertion, () => {
    it('passes when every segment text matches the golden one, whitespace apart', () => {
        const actual = [
            new SegmentText(1, 'Hello  there.\nGeneral greeting.'),
            new SegmentText(2, ' Second segment text. '),
            new SegmentText(3, 'Third segment text.'),
        ];

        const assertions = new TranscriptAssertion(expected, actual).evaluate();

        expect(assertions[0].isPassed).toBe(true);
        expect(assertions[0].detail).toContain('all 3 segment texts match');
    });

    it('names the mismatching segment and its text in the detail', () => {
        const actual = [
            new SegmentText(1, 'Hello there. General greeting.'),
            new SegmentText(2, 'Something else entirely.'),
            new SegmentText(3, 'Third segment text.'),
        ];

        const assertions = new TranscriptAssertion(expected, actual).evaluate();

        expect(assertions[0].isPassed).toBe(false);
        expect(assertions[0].detail).toContain('s2');
        expect(assertions[0].detail).toContain('Something else entirely.');
    });

    it('flags a segment the run lost and a segment it invented', () => {
        const lost = [new SegmentText(1, 'Hello there. General greeting.'), new SegmentText(3, 'Third segment text.')];

        const lostAssertions = new TranscriptAssertion(expected, lost).evaluate();
        const inventedAssertions = new TranscriptAssertion(expected.slice(0, 2), [
            new SegmentText(1, 'Hello there. General greeting.'),
            new SegmentText(2, 'Second segment text.'),
            new SegmentText(9, 'A segment nobody expected.'),
        ]).evaluate();

        expect(findAssertion(lostAssertions, 'transcriptText').detail).toContain('s2: missing from the run');
        expect(findAssertion(inventedAssertions, 'transcriptText').detail).toContain('s9: unexpected segment');
    });

    it('truncates a quoted text longer than 80 characters', () => {
        const longText = 'word '.repeat(30).trim();

        const assertions = new TranscriptAssertion([new SegmentText(1, 'short')], [new SegmentText(1, longText)]).evaluate();

        expect(assertions[0].detail).toContain(`${longText.slice(0, 77)}...`);
        expect(assertions[0].detail).not.toContain(longText);
    });
});
