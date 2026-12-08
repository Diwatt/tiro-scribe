import type { DivergentWord } from './Value/DivergentWord';
import type { FusionTranscript } from './Value/FusionTranscript';
import type { FusionTurn } from './Value/FusionTurn';
import type { TrackSignal } from './Value/TrackSignal';
import { TurnAgreement } from './Value/TurnAgreement';

/**
 * FusionDeltaFormatter - the bounded track delta the arbitration appends to its
 * dialogue window (docs/LIVE_PIPELINE.md § 6): one header line naming the
 * reference and the declared tracks, then one line per divergent turn with its
 * per-track signals and at most five divergent words. A session where no track
 * spoke produces no text at all, so the arbiter never reads an absent signal as
 * agreement. Lossy on purpose: the agreed turns and the full reference text
 * stay out of the prompt.
 */
export class FusionDeltaFormatter {
    public static readonly MAX_DIVERGENT_WORDS = 5;

    private static readonly NO_TRACK = 'none';

    private static readonly NO_VALUE = 'n/a';

    private static readonly VARIANT_SEPARATOR = '|';

    public static getTextOf(fused: FusionTranscript): string | null {
        if (fused.getCountOf(TurnAgreement.ReferenceOnly) === fused.turns.length) {
            return null;
        }
        const lines = [FusionDeltaFormatter.getHeaderOf(fused)];
        for (const turn of fused.turns) {
            if (turn.getAgreement() === TurnAgreement.Divergent) {
                lines.push(FusionDeltaFormatter.getTurnLineOf(turn));
            }
        }

        return lines.join('\n');
    }

    private static getDeltaOf(turn: FusionTurn): string {
        return turn.divergentWords
            .slice(0, FusionDeltaFormatter.MAX_DIVERGENT_WORDS)
            .map((word) => FusionDeltaFormatter.getWordTextOf(word))
            .join(' ');
    }

    private static getHeaderOf(fused: FusionTranscript): string {
        const tracks = fused.tracks.map((track) => `${track.sourceId}:${track.mode}`).join(',');

        return [
            'fusion',
            `reference=${fused.referenceSourceId}`,
            `locale=${fused.locale}`,
            `turns=${fused.turns.length}`,
            `agreed=${fused.getCountOf(TurnAgreement.Agreed)}`,
            `divergent=${fused.getCountOf(TurnAgreement.Divergent)}`,
            `reference-only=${fused.getCountOf(TurnAgreement.ReferenceOnly)}`,
            `tracks=${tracks.length > 0 ? tracks : FusionDeltaFormatter.NO_TRACK}`,
        ].join(' ');
    }

    private static getRoundedOf(value: number | null): string {
        if (value === null) {
            return FusionDeltaFormatter.NO_VALUE;
        }

        return value.toFixed(2);
    }

    private static getSignalTextOf(signal: TrackSignal): string {
        const parts = [`${signal.sourceId}:coverage=${FusionDeltaFormatter.getRoundedOf(signal.coverage)}`];
        if (signal.confidenceMean !== null) {
            parts.push(`confidence=${FusionDeltaFormatter.getRoundedOf(signal.confidenceMean)}`);
        }

        return parts.join(',');
    }

    private static getTurnLineOf(turn: FusionTurn): string {
        const parts = [`turn=${turn.id}`, `${turn.startMs}-${turn.endMs}ms`];
        for (const signal of turn.signals) {
            if (signal.agreement !== TurnAgreement.ReferenceOnly) {
                parts.push(FusionDeltaFormatter.getSignalTextOf(signal));
            }
        }
        parts.push(`delta=${FusionDeltaFormatter.getDeltaOf(turn)}`);

        return parts.join(' ');
    }

    private static getWordTextOf(word: DivergentWord): string {
        const variants = word.variants.map((variant) => variant.text).join(FusionDeltaFormatter.VARIANT_SEPARATOR);
        if (word.reference === null) {
            return `+${variants}`;
        }
        if (word.variants.length === 0) {
            return `-${word.reference.text}`;
        }

        return `${word.reference.text}>${variants}`;
    }
}
