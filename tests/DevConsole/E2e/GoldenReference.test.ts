import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GoldenReference } from '@/DevConsole/E2e/GoldenReference';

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
const MINI_REFERENCE = readFileSync(path.join(__dirname, 'fixtures', 'e2e_reference_mini.json'), 'utf8');
const REFERENCE_PATH = '/data/files/e2e-reference/e2e_reference_w03.json';

describe(GoldenReference, () => {
    beforeEach(() => {
        mockedModule.contents.clear();
    });

    it('parses the pushed reference into expected segment bounds', () => {
        const reference = GoldenReference.parse(MINI_REFERENCE);

        expect(reference.extractAudioMs).toBe(64680);
        expect(reference.expectedBounds.map((bounds) => bounds.segmentNumber)).toEqual([1, 2, 3]);
        expect(reference.expectedBounds[0].startMs).toBe(664);
        expect(reference.expectedBounds[2].endMs).toBe(64552);
    });

    it('carries the sha256 of the parsed json and exposes it as a verdict assertion', () => {
        const expectedSha256 = createHash('sha256').update(MINI_REFERENCE).digest('hex');
        const reference = GoldenReference.parse(MINI_REFERENCE);
        const assertion = reference.identityAssertion();

        expect(reference.sha256).toBe(expectedSha256);
        expect(assertion.name).toBe('goldenSha256');
        expect(assertion.isPassed).toBe(true);
        expect(assertion.detail).toBe(expectedSha256);
    });

    it('rejects a reference that does not match the schema', () => {
        const malformed = JSON.stringify({ extractAudioMs: 64680, segments: [{ segment: 1, startMs: 'x' }] });

        expect(() => GoldenReference.parse(malformed)).toThrow();
    });

    it('ignores the text keys an older pushed file may still carry', () => {
        const legacy = JSON.stringify({
            extractAudioMs: 64680,
            segments: [{ segment: 1, startMs: 664, endMs: 14152, text: 'Legacy text.' }],
        });

        expect(GoldenReference.parse(legacy).expectedBounds[0].endMs).toBe(14152);
    });

    it('reads and parses the pushed file', async () => {
        mockedModule.contents.set(`file://${REFERENCE_PATH}`, MINI_REFERENCE);

        const reference = await GoldenReference.read(REFERENCE_PATH);

        expect(reference.expectedBounds).toHaveLength(3);
    });

    it('fails with GOLDEN_REFERENCE_MISSING when the file was not pushed', async () => {
        await expect(GoldenReference.read(REFERENCE_PATH)).rejects.toMatchObject({ code: 'GOLDEN_REFERENCE_MISSING' });
    });
});
