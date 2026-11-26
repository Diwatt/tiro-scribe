import { File } from 'expo-file-system';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import { GoldenText } from './GoldenText';
import { SegmentText } from './SegmentText';

/**
 * The hand-corrected transcript of the extract: the ground truth the quality
 * guard scores against. Public-podcast text versioned with the goldens, never
 * clinical audio. Conventions like [?] and [mot ?] mark words the human could
 * not certify: the WER normalization drops them.
 */
export class HumanTruth {
    public readonly truthTexts: readonly SegmentText[];

    private constructor(truthTexts: readonly SegmentText[]) {
        this.truthTexts = truthTexts;
    }

    /** @throws {ZodError} When the JSON does not match the schema. */
    public static parse(json: string): HumanTruth {
        const payload = GoldenText.SCHEMA.parse(JSON.parse(json));

        return new HumanTruth(payload.segments.map((row) => new SegmentText(row.segment, row.text)));
    }

    /** @throws {E2eScenarioException} When the file was not pushed. */
    public static async read(path: string): Promise<HumanTruth> {
        const file = new File(`file://${path}`);
        if (!file.exists) {
            throw new E2eScenarioException(
                `Human truth is missing: ${path} (push it before running the scenario)`,
                'GOLDEN_REFERENCE_MISSING',
            );
        }

        return HumanTruth.parse(await file.text());
    }
}
