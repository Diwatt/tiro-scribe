import { AssertionResult } from './AssertionResult';
import { WordErrorRate } from './WordErrorRate';
import { WordErrorRateMeasure } from './WordErrorRateMeasure';
import type { SegmentText } from './SegmentText';

/**
 * Quality guard of the transcript: the WER of the run against the
 * hand-corrected human truth must stay under the threshold on every platform.
 * The per-platform text golden only pins a runtime to its own past output; this
 * assertion is what keeps every runtime close to the words actually spoken.
 */
export class TranscriptQualityAssertion {
    public static readonly MAX_WER_PERCENT = 15;

    private readonly total: WordErrorRateMeasure;
    private readonly perSegmentDetail: string;

    public constructor(truth: readonly SegmentText[], actual: readonly SegmentText[]) {
        const actualByNumber = new Map(actual.map((segment) => [segment.segmentNumber, segment]));
        let nbErrors = 0;
        let nbReferenceWords = 0;
        this.perSegmentDetail = truth
            .map((segment) => {
                const actualSegment = actualByNumber.get(segment.segmentNumber);
                if (actualSegment == null) {
                    const referenceWords = WordErrorRate.normalizeWords(segment.text);
                    nbErrors += referenceWords.length;
                    nbReferenceWords += referenceWords.length;

                    return `s${segment.segmentNumber} missing`;
                }
                const measure = WordErrorRate.measure(
                    WordErrorRate.normalizeWords(segment.text),
                    WordErrorRate.normalizeWords(actualSegment.text),
                );
                nbErrors += measure.nbErrors;
                nbReferenceWords += measure.nbReferenceWords;

                return `s${segment.segmentNumber} ${measure.getPercent().toFixed(1)}%`;
            })
            .join(', ');
        this.total = new WordErrorRateMeasure(nbErrors, nbReferenceWords);
    }

    public evaluate(): AssertionResult {
        const percent = this.total.getPercent();

        return new AssertionResult(
            'transcriptQuality',
            percent <= TranscriptQualityAssertion.MAX_WER_PERCENT,
            `total WER ${percent.toFixed(1)}% vs the human truth (limit ${TranscriptQualityAssertion.MAX_WER_PERCENT}%): ${this.perSegmentDetail}`,
        );
    }

    public getTotalWer(): WordErrorRateMeasure {
        return this.total;
    }
}
