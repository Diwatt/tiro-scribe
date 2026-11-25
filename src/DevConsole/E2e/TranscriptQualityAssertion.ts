import { AssertionResult } from './AssertionResult';
import { WordErrorRate } from './WordErrorRate';
import { WordErrorRateMeasure } from './WordErrorRateMeasure';
import type { WindowText } from './WindowText';

/**
 * Quality guard of the transcript: the WER of the run against the
 * hand-corrected human truth must stay under the threshold on every platform.
 * The per-platform text golden only pins a runtime to its own past output; this
 * assertion is what keeps every runtime close to the words actually spoken.
 */
export class TranscriptQualityAssertion {
    public static readonly MAX_WER_PERCENT = 15;

    private readonly total: WordErrorRateMeasure;
    private readonly perWindowDetail: string;

    public constructor(truth: readonly WindowText[], actual: readonly WindowText[]) {
        const actualByNumber = new Map(actual.map((window) => [window.windowNumber, window]));
        let nbErrors = 0;
        let nbReferenceWords = 0;
        this.perWindowDetail = truth
            .map((window) => {
                const actualWindow = actualByNumber.get(window.windowNumber);
                if (actualWindow == null) {
                    const referenceWords = WordErrorRate.normalizeWords(window.text);
                    nbErrors += referenceWords.length;
                    nbReferenceWords += referenceWords.length;

                    return `w${window.windowNumber} missing`;
                }
                const measure = WordErrorRate.measure(
                    WordErrorRate.normalizeWords(window.text),
                    WordErrorRate.normalizeWords(actualWindow.text),
                );
                nbErrors += measure.nbErrors;
                nbReferenceWords += measure.nbReferenceWords;

                return `w${window.windowNumber} ${measure.getPercent().toFixed(1)}%`;
            })
            .join(', ');
        this.total = new WordErrorRateMeasure(nbErrors, nbReferenceWords);
    }

    public evaluate(): AssertionResult {
        const percent = this.total.getPercent();

        return new AssertionResult(
            'transcriptQuality',
            percent <= TranscriptQualityAssertion.MAX_WER_PERCENT,
            `total WER ${percent.toFixed(1)}% vs the human truth (limit ${TranscriptQualityAssertion.MAX_WER_PERCENT}%): ${this.perWindowDetail}`,
        );
    }

    public getTotalWer(): WordErrorRateMeasure {
        return this.total;
    }
}
