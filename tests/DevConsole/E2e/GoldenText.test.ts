import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GoldenText } from '@/DevConsole/E2e/GoldenText';
import { HumanTruth } from '@/DevConsole/E2e/HumanTruth';

jest.mock('expo-file-system', () => {
    const contents = new Map<string, string>();
    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return contents.has(this.uri);
        }

        public async text(): Promise<string> {
            return contents.get(this.uri) ?? '';
        }
    }

    return { File: MockFile, contents };
});

const mockedModule = jest.requireMock('expo-file-system') as { contents: Map<string, string> };
const MINI_TEXT = readFileSync(path.join(__dirname, 'fixtures', 'e2e_reference_mini.text.json'), 'utf8');
const TEXT_PATH = '/data/files/e2e-reference/e2e_reference_w03.text.json';

describe(GoldenText, () => {
    beforeEach(() => {
        mockedModule.contents.clear();
    });

    it('parses the pushed text golden into expected segment texts', () => {
        const textGolden = GoldenText.parse(MINI_TEXT);

        expect(textGolden.expectedTexts.map((segment) => segment.segmentNumber)).toEqual([1, 2, 3]);
        expect(textGolden.expectedTexts[1].text).toBe('Second segment text.');
    });

    it('carries the sha256 of the parsed json and exposes it as a verdict assertion', () => {
        const expectedSha256 = createHash('sha256').update(MINI_TEXT).digest('hex');
        const textGolden = GoldenText.parse(MINI_TEXT);
        const assertion = textGolden.identityAssertion();

        expect(textGolden.sha256).toBe(expectedSha256);
        expect(assertion.name).toBe('textGoldenSha256');
        expect(assertion.isPassed).toBe(true);
        expect(assertion.detail).toBe(expectedSha256);
    });

    it('rejects a text golden that does not match the schema', () => {
        expect(() => GoldenText.parse(JSON.stringify({ segments: [{ segment: 'one', text: 'x' }] }))).toThrow();
    });

    it('reads and parses the pushed file', async () => {
        mockedModule.contents.set(`file://${TEXT_PATH}`, MINI_TEXT);

        const textGolden = await GoldenText.read(TEXT_PATH);

        expect(textGolden.expectedTexts).toHaveLength(3);
    });

    it('fails with GOLDEN_REFERENCE_MISSING when the file was not pushed', async () => {
        await expect(GoldenText.read(TEXT_PATH)).rejects.toMatchObject({ code: 'GOLDEN_REFERENCE_MISSING' });
    });
});

describe(HumanTruth, () => {
    it('parses the truth with the segmented-text schema', () => {
        const truth = HumanTruth.parse(MINI_TEXT);

        expect(truth.truthTexts.map((segment) => segment.segmentNumber)).toEqual([1, 2, 3]);
        expect(truth.truthTexts[2].text).toBe('Third segment text.');
    });

    it('rejects a truth file that does not match the schema', () => {
        expect(() => HumanTruth.parse(JSON.stringify({ segments: 'all of it' }))).toThrow();
    });
});
