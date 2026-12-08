import type { VariantReading } from './Value/VariantReading';
import type { CollatedTranscript } from './Value/CollatedTranscript';
import type { CollatedTurn } from './Value/CollatedTurn';
import type { TrackSignal } from './Value/TrackSignal';
import { TurnAgreement } from './Value/TurnAgreement';

/**
 * CollationDeltaFormatter - the bounded track delta the arbitration appends to its
 * dialogue window (docs/LIVE_PIPELINE.md § 6): one header line naming the
 * reference and the declared tracks, then one line per divergent turn with its
 * per-track signals and at most five divergent words. A session where no track
 * spoke produces no text at all, so the arbiter never reads an absent signal as
 * agreement. Lossy on purpose: the agreed turns and the full reference text
 * stay out of the prompt.
 */
export class CollationDeltaFormatter {
    public static readonly MAX_VARIANT_READINGS = 5;

    private static readonly NO_TRACK = 'none';

    private static readonly NO_VALUE = 'n/a';

    private static readonly VARIANT_SEPARATOR = '|';

    public static getTextOf(collated: CollatedTranscript): string | null {
        if (collated.getCountOf(TurnAgreement.ReferenceOnly) === collated.turns.length) {
            return null;
        }
        const lines = [CollationDeltaFormatter.getHeaderOf(collated)];
        for (const turn of collated.turns) {
            if (turn.getAgreement() === TurnAgreement.Divergent) {
                lines.push(CollationDeltaFormatter.getTurnLineOf(turn));
            }
        }

        return lines.join('\n');
    }

    private static getDeltaOf(turn: CollatedTurn): string {
        return turn.variantReadings
            .slice(0, CollationDeltaFormatter.MAX_VARIANT_READINGS)
            .map((word) => CollationDeltaFormatter.getWordTextOf(word))
            .join(' ');
    }

    private static getHeaderOf(collated: CollatedTranscript): string {
        const tracks = collated.tracks.map((track) => `${track.sourceId}:${track.mode}`).join(',');

        return [
            'collation',
            `reference=${collated.referenceSourceId}`,
            `locale=${collated.locale}`,
            `turns=${collated.turns.length}`,
            `agreed=${collated.getCountOf(TurnAgreement.Agreed)}`,
            `divergent=${collated.getCountOf(TurnAgreement.Divergent)}`,
            `reference-only=${collated.getCountOf(TurnAgreement.ReferenceOnly)}`,
            `tracks=${tracks.length > 0 ? tracks : CollationDeltaFormatter.NO_TRACK}`,
        ].join(' ');
    }

    private static getRoundedOf(value: number | null): string {
        if (value === null) {
            return CollationDeltaFormatter.NO_VALUE;
        }

        return value.toFixed(2);
    }

    private static getSignalTextOf(signal: TrackSignal): string {
        const parts = [`${signal.sourceId}:coverage=${CollationDeltaFormatter.getRoundedOf(signal.coverage)}`];
        if (signal.confidenceMean !== null) {
            parts.push(`confidence=${CollationDeltaFormatter.getRoundedOf(signal.confidenceMean)}`);
        }

        return parts.join(',');
    }

    private static getTurnLineOf(turn: CollatedTurn): string {
        const parts = [`turn=${turn.id}`, `${turn.startMs}-${turn.endMs}ms`];
        for (const signal of turn.signals) {
            if (signal.agreement !== TurnAgreement.ReferenceOnly) {
                parts.push(CollationDeltaFormatter.getSignalTextOf(signal));
            }
        }
        parts.push(`delta=${CollationDeltaFormatter.getDeltaOf(turn)}`);

        return parts.join(' ');
    }

    private static getWordTextOf(word: VariantReading): string {
        const variants = word.variants.map((variant) => variant.text).join(CollationDeltaFormatter.VARIANT_SEPARATOR);
        if (word.referenceText === null) {
            return `+${variants}`;
        }
        if (word.variants.length === 0) {
            return `-${word.referenceText}`;
        }

        return `${word.referenceText}>${variants}`;
    }
}
