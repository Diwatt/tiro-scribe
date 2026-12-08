import QuickCrypto, { Buffer } from 'react-native-quick-crypto';
import { File } from 'expo-file-system';
import { z } from 'zod';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import { AssertionResult } from './AssertionResult';
import { SegmentText } from './SegmentText';

type GoldenTextPayload = z.infer<typeof GoldenText.SCHEMA>;

/**
 * The transcript golden of ONE platform (android, ios-simulator, ...): the exact
 * segment texts its runtime produces, deterministically. The common golden pins
 * the bounds for every platform; the words differ per runtime, so each platform
 * pushes and compares against its own text file.
 */
export class GoldenText {
    public static readonly SCHEMA = z.object({
        segments: z.object({ segment: z.number(), text: z.string() }).array(),
    });

    public readonly expectedTexts: readonly SegmentText[];
    public readonly sha256: string;

    private constructor(payload: GoldenTextPayload, sha256: string) {
        this.sha256 = sha256;
        this.expectedTexts = payload.segments.map((row) => new SegmentText(row.segment, row.text));
    }

    /** @throws {ZodError} When the JSON does not match the schema. */
    public static parse(json: string): GoldenText {
        return new GoldenText(GoldenText.SCHEMA.parse(JSON.parse(json)), GoldenText.getSha256Of(json));
    }

    /** Identity of the platform text golden the run compared against: the verdict
     * carries it next to the common golden sha256. */
    public identityAssertion(): AssertionResult {
        return new AssertionResult('textGoldenSha256', true, this.sha256);
    }

    /** @throws {E2eScenarioException} When the file was not pushed. */
    public static async read(path: string): Promise<GoldenText> {
        const file = new File(`file://${path}`);
        if (!file.exists) {
            throw new E2eScenarioException(
                `Platform text golden is missing: ${path} (push it before running the scenario)`,
                'GOLDEN_REFERENCE_MISSING',
            );
        }

        return GoldenText.parse(await file.text());
    }

    private static getSha256Of(json: string): string {
        const hash = QuickCrypto.createHash('sha256');
        hash.update(Buffer.from(json, 'utf8'));

        return hash.digest('hex');
    }
}
