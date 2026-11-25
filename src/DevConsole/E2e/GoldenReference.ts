import QuickCrypto, { Buffer } from 'react-native-quick-crypto';
import { File } from 'expo-file-system';
import { z } from 'zod';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import { AssertionResult } from './AssertionResult';
import { ExpectedWindowBounds } from './ExpectedWindowBounds';
import { WindowText } from './WindowText';

type GoldenReferencePayload = z.infer<typeof GoldenReference.SCHEMA>;

/** Expected window bounds and texts of the golden run, read from the JSON pushed by scripts/PushGolden.ts. */
export class GoldenReference {
    public static readonly SCHEMA = z.object({
        extractAudioMs: z.number(),
        windows: z
            .object({ window: z.number(), startMs: z.number(), endMs: z.number(), text: z.string() })
            .array(),
    });

    public readonly extractAudioMs: number;
    public readonly expectedBounds: readonly ExpectedWindowBounds[];
    public readonly expectedTexts: readonly WindowText[];
    public readonly sha256: string;

    private constructor(payload: GoldenReferencePayload, sha256: string) {
        this.extractAudioMs = payload.extractAudioMs;
        this.sha256 = sha256;
        this.expectedBounds = payload.windows.map((row) => new ExpectedWindowBounds(row.window, row.startMs, row.endMs));
        this.expectedTexts = payload.windows.map((row) => new WindowText(row.window, row.text));
    }

    /** @throws {ZodError} When the JSON does not match the schema. */
    public static parse(json: string): GoldenReference {
        return new GoldenReference(GoldenReference.SCHEMA.parse(JSON.parse(json)), GoldenReference.sha256Of(json));
    }

    /** Identity of the reference the run compared against: the verdict carries it so a
     * stale pushed file (Mac manifest instead of device golden) is visible in the artifact. */
    public identityAssertion(): AssertionResult {
        return new AssertionResult('goldenSha256', true, this.sha256);
    }

    /** @throws {E2eScenarioException} When the file was not pushed. */
    public static async read(path: string): Promise<GoldenReference> {
        const file = new File(`file://${path}`);
        if (!file.exists) {
            throw new E2eScenarioException(
                `Golden reference is missing: ${path} (adb push it before running the scenario)`,
                'GOLDEN_REFERENCE_MISSING',
            );
        }

        return GoldenReference.parse(await file.text());
    }

    private static sha256Of(json: string): string {
        const hash = QuickCrypto.createHash('sha256');
        hash.update(Buffer.from(json, 'utf8'));

        return hash.digest('hex');
    }
}
