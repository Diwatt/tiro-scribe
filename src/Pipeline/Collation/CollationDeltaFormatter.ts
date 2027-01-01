import type { VariantReading } from './Value/VariantReading';
import type { CollatedTranscript } from './Value/CollatedTranscript';
import type { CollatedTurn } from './Value/CollatedTurn';
import type { TrackSignal } from './Value/TrackSignal';
import { TurnAgreement } from './Value/TurnAgreement';

/**
 * CollationDeltaFormatter - the bounded track delta the arbitration appends to
 * its dialogue window (docs/LIVE_PIPELINE.md § 6): a header naming the reference
 * and the declared tracks, then one line per divergent turn, lossy on purpose.
 * A session where no track spoke produces no text at all.
 */
export class CollationDeltaFormatter {
    public static readonly MAX_VARIANT_READINGS = 5;

    private static readonly NO_TRACK = 'none';

    private static readonly NO_VALUE = 'n/a';

    private static readonly VARIANT_SEPARATOR = '|';

    public static getText(collated: CollatedTranscript): string | null {
        if (collated.getCount(TurnAgreement.ReferenceOnly) === collated.turns.length) {
            return null;
        }
        const lines = [CollationDeltaFormatter.getHeader(collated)];
        for (const turn of collated.turns) {
            if (turn.getAgreement() === TurnAgreement.Divergent) {
                lines.push(CollationDeltaFormatter.getTurnLine(turn));
            }
        }

        return lines.join('\n');
    }

    private static getDelta(turn: CollatedTurn): string {
        return turn.variantReadings
            .slice(0, CollationDeltaFormatter.MAX_VARIANT_READINGS)
            .map((word) => CollationDeltaFormatter.getWordText(word))
            .join(' ');
    }

    private static getHeader(collated: CollatedTranscript): string {
        const tracks = collated.tracks.map((track) => `${track.sourceId}:${track.mode}`).join(',');

        return [
            'collation',
            `reference=${collated.referenceSourceId}`,
            `locale=${collated.locale}`,
            `turns=${collated.turns.length}`,
            `agreed=${collated.getCount(TurnAgreement.Agreed)}`,
            `divergent=${collated.getCount(TurnAgreement.Divergent)}`,
            `reference-only=${collated.getCount(TurnAgreement.ReferenceOnly)}`,
            `tracks=${tracks.length > 0 ? tracks : CollationDeltaFormatter.NO_TRACK}`,
        ].join(' ');
    }

    private static getRounded(value: number | null): string {
        if (value === null) {
            return CollationDeltaFormatter.NO_VALUE;
        }

        return value.toFixed(2);
    }

    private static getSignalText(signal: TrackSignal): string {
        const parts = [`${signal.sourceId}:coverage=${CollationDeltaFormatter.getRounded(signal.coverage)}`];
        if (signal.confidenceMean !== null) {
            parts.push(`confidence=${CollationDeltaFormatter.getRounded(signal.confidenceMean)}`);
        }

        return parts.join(',');
    }

    private static getTurnLine(turn: CollatedTurn): string {
        const parts = [`turn=${turn.reference.id}`, `${turn.reference.startMs}-${turn.reference.endMs}ms`];
        for (const signal of turn.signals) {
            if (signal.agreement !== TurnAgreement.ReferenceOnly) {
                parts.push(CollationDeltaFormatter.getSignalText(signal));
            }
        }
        parts.push(`delta=${CollationDeltaFormatter.getDelta(turn)}`);

        return parts.join(' ');
    }

    private static getWordText(word: VariantReading): string {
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
