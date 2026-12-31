import type { SpeechStatement } from 'on-device-speech';
import { Container } from '@/Core/Container';
import type { CollatedTranscript } from './Value/CollatedTranscript';
import type { CollatedTurn } from './Value/CollatedTurn';
import type { Track } from './Value/Track';
import { TrackMode } from './Value/TrackMode';
import { TurnAgreement } from './Value/TurnAgreement';
import { WitnessReport } from './Value/WitnessReport';
import { WitnessReason, WitnessSignal, WitnessSignalKind } from './Value/WitnessSignal';

/**
 * TranscriptDoubtFinder - the surgical J3.2 witness: it reads the collated
 * transcript and reports two doubts without ever rewriting the reference text —
 * a native statement the reference never carried (missed speech), and a
 * reference turn a confident native engine reads very differently (uncertain
 * turn). No track means an empty report; an engine without confidence (SODA)
 * can report a hole but never flags a turn as doubtful.
 */
export class TranscriptDoubtFinder {
    /** A native statement worth calling a hole: enough words or enough audio. */
    public static readonly MIN_TRACK_WORDS = 3;
    public static readonly MIN_TRACK_MS = 1200;
    /** Only an engine that publishes a confidence can flag a turn; below this
     * the engine's own words are too weak to doubt the reference. */
    public static readonly TRUSTED_TRACK_CONFIDENCE = 0.75;
    /** A statement counts as hole when less than this share of its span is
     * covered by reference turns. */
    public static readonly UNCOVERED_OVERLAP_RATIO = 0.25;
    /** Half the turn's words read differently: a probable hallucination, not a
     * boundary disagreement. */
    public static readonly STRONG_DIVERGENCE_RATIO = 0.5;
    /** Below this many reference words a divergence reads as filler noise. */
    public static readonly MIN_REFERENCE_WORDS = 3;

    public getWitness(transcript: CollatedTranscript): WitnessReport {
        const signals: WitnessSignal[] = [];
        for (const track of transcript.tracks) {
            signals.push(...this.getMissedSpeech(track, transcript));
        }
        for (const turn of transcript.turns) {
            signals.push(...this.getUncertainSignals(turn));
        }

        return new WitnessReport(signals);
    }

    private getMissedSpeech(track: Track, transcript: CollatedTranscript): WitnessSignal[] {
        if (track.mode === TrackMode.Absent) {
            return [];
        }
        const signals: WitnessSignal[] = [];
        for (const statement of track.statements) {
            if (!TranscriptDoubtFinder.isSubstantial(statement)) {
                continue;
            }
            const confidence =
                track.mode === TrackMode.Complete ? TranscriptDoubtFinder.getMeanConfidence(statement) : null;
            if (confidence !== null && confidence < TranscriptDoubtFinder.TRUSTED_TRACK_CONFIDENCE) {
                continue; // the engine's own words are doubtful: no hole to report
            }
            if (TranscriptDoubtFinder.getCoverage(statement, transcript) > TranscriptDoubtFinder.UNCOVERED_OVERLAP_RATIO) {
                continue; // the reference carries that span
            }
            signals.push(
                new WitnessSignal(
                    WitnessSignalKind.MissedSpeech,
                    WitnessReason.TrackSpeechWithoutReference,
                    statement.startMs,
                    statement.endMs,
                    null,
                    track.sourceId,
                    null,
                    confidence,
                ),
            );
        }

        return signals;
    }

    private getUncertainSignals(turn: CollatedTurn): WitnessSignal[] {
        if (turn.words.length < TranscriptDoubtFinder.MIN_REFERENCE_WORDS) {
            return [];
        }
        const signals: WitnessSignal[] = [];
        for (const trackSignal of turn.signals) {
            if (trackSignal.agreement !== TurnAgreement.Divergent || trackSignal.confidenceMean == null) {
                continue; // an engine without confidence never flags a turn
            }
            if (trackSignal.confidenceMean < TranscriptDoubtFinder.TRUSTED_TRACK_CONFIDENCE) {
                continue;
            }
            const divergence = TranscriptDoubtFinder.getDivergence(turn, trackSignal.sourceId);
            if (divergence < TranscriptDoubtFinder.STRONG_DIVERGENCE_RATIO) {
                continue;
            }
            signals.push(
                new WitnessSignal(
                    WitnessSignalKind.UncertainTurn,
                    WitnessReason.StrongDivergence,
                    turn.startMs,
                    turn.endMs,
                    turn.id,
                    trackSignal.sourceId,
                    divergence,
                    trackSignal.confidenceMean,
                ),
            );
        }

        return signals;
    }

    private static isSubstantial(statement: SpeechStatement): boolean {
        return (
            statement.words.length >= TranscriptDoubtFinder.MIN_TRACK_WORDS ||
            statement.endMs - statement.startMs >= TranscriptDoubtFinder.MIN_TRACK_MS
        );
    }

    private static getMeanConfidence(statement: SpeechStatement): number | null {
        if (statement.words.length === 0) {
            return null;
        }
        let total = 0;
        for (const word of statement.words) {
            total += word.confidence;
        }

        return total / statement.words.length;
    }

    /** The share of the statement's span covered by reference turns, clamped to [0, 1]. */
    private static getCoverage(statement: SpeechStatement, transcript: CollatedTranscript): number {
        const durationMs = statement.endMs - statement.startMs;
        if (durationMs <= 0) {
            return 1;
        }
        let coveredMs = 0;
        for (const turn of transcript.turns) {
            const overlapMs = Math.min(turn.endMs, statement.endMs) - Math.max(turn.startMs, statement.startMs);
            if (overlapMs > 0) {
                coveredMs += overlapMs;
            }
        }

        return Math.min(1, coveredMs / durationMs);
    }

    /** The share of the turn's words one track reads differently (a variant
     * reading or an inserted word), clamped to [0, 1]. */
    private static getDivergence(turn: CollatedTurn, sourceId: string): number {
        let nbDivergent = 0;
        for (const reading of turn.variantReadings) {
            if (reading.variants.some((variant) => variant.sourceId === sourceId)) {
                nbDivergent += 1;
            }
        }

        return Math.min(1, nbDivergent / turn.words.length);
    }
}

Container.register(TranscriptDoubtFinder, () => new TranscriptDoubtFinder());
