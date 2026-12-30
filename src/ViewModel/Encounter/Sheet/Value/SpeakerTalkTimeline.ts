import { Speaker, SpeechTurn } from '@/Entity';
import { SpeakerTalk } from './SpeakerTalk';
import { SpeakerTalkSpan } from './SpeakerTalkSpan';

/**
 * SpeakerTalkTimeline - the encounter sheet's speaking-time facts, read from the stored
 * turns (nothing new persisted): who spoke when (merged runs on the encounter
 * time base), how long and in how many turns each speaker holds the floor,
 * and the patient's share of the spoken time. The display's binary speaker
 * assumption applies: only the therapist label is named, every other turn
 * (patient or unattributed) counts as the patient's. patientShare is null
 * when no turn carries measurable time - never a NaN ratio.
 */
export class SpeakerTalkTimeline {
    public constructor(
        public readonly patient: SpeakerTalk,
        public readonly therapist: SpeakerTalk,
        public readonly spans: readonly SpeakerTalkSpan[],
        public readonly totalDurationMs: number,
        public readonly patientShare: number | null,
    ) {}

    /** The span's start as a percent of the encounter time base (0 on an
     * empty base). */
    public getLeftPercent(span: SpeakerTalkSpan): number {
        if (this.totalDurationMs <= 0) {
            return 0;
        }

        return (span.startMs / this.totalDurationMs) * 100;
    }

    /** The span's width as a percent of the encounter time base (0 on an
     * empty base, negative on a degenerate span). */
    public getWidthPercent(span: SpeakerTalkSpan): number {
        if (this.totalDurationMs <= 0) {
            return 0;
        }

        return ((span.endMs - span.startMs) / this.totalDurationMs) * 100;
    }

    /** The patient's share of the spoken time, rounded for display; null while no turn carries measurable time. */
    public getPatientSharePercent(): number | null {
        return SpeakerTalkTimeline.toPercent(this.patientShare);
    }

    /** The therapist's share of the spoken time; null while no turn carries measurable time. */
    public getTherapistShare(): number | null {
        if (this.patientShare === null) {
            return null;
        }

        return 1 - this.patientShare;
    }

    /** The therapist's share of the spoken time, rounded for display; null while no turn carries measurable time. */
    public getTherapistSharePercent(): number | null {
        return SpeakerTalkTimeline.toPercent(this.getTherapistShare());
    }

    /** The runs covering a non-zero width of the encounter time base. */
    public getVisibleSpans(): readonly SpeakerTalkSpan[] {
        return this.spans.filter((span) => this.getWidthPercent(span) > 0);
    }

    /** False only when the transcript carries no turn at all: the bar and the
     * rows hide instead of showing zeros. */
    public isEmpty(): boolean {
        return this.patient.nbTurns === 0 && this.therapist.nbTurns === 0;
    }

    public static of(speechTurns: readonly SpeechTurn[], totalDurationMs: number): SpeakerTalkTimeline {
        const patient = SpeakerTalkTimeline.getTalk(speechTurns, Speaker.Patient);
        const therapist = SpeakerTalkTimeline.getTalk(speechTurns, Speaker.Therapist);
        const spokenTotalMs = patient.spokenMs + therapist.spokenMs;
        const patientShare = spokenTotalMs === 0 ? null : patient.spokenMs / spokenTotalMs;

        return new SpeakerTalkTimeline(
            patient,
            therapist,
            SpeakerTalkTimeline.mergeRuns(speechTurns, totalDurationMs),
            totalDurationMs,
            patientShare,
        );
    }

    private static toPercent(share: number | null): number | null {
        if (share === null) {
            return null;
        }

        return Math.round(share * 100);
    }

    private static getTalk(speechTurns: readonly SpeechTurn[], speaker: Speaker): SpeakerTalk {
        let spokenMs = 0;
        let nbTurns = 0;
        for (const turn of speechTurns) {
            if (SpeakerTalkTimeline.getSpeaker(turn) !== speaker) {
                continue;
            }
            nbTurns = nbTurns + 1;
            spokenMs = spokenMs + (turn.endTime - turn.startTime);
        }

        return new SpeakerTalk(nbTurns, spokenMs);
    }

    /** Runs in reading order regardless of the stored order; a run never
     * paints past the encounter time base. */
    private static mergeRuns(speechTurns: readonly SpeechTurn[], totalDurationMs: number): readonly SpeakerTalkSpan[] {
        const spans: SpeakerTalkSpan[] = [];
        const ordered = [...speechTurns].sort((first, second) => first.startTime - second.startTime);
        for (const turn of ordered) {
            const endMs = SpeakerTalkTimeline.getClampedEnd(turn, totalDurationMs);
            const last = spans[spans.length - 1];
            const speaker = SpeakerTalkTimeline.getSpeaker(turn);
            if (last !== undefined && last.speaker === speaker) {
                spans[spans.length - 1] = new SpeakerTalkSpan(speaker, last.startMs, Math.max(last.endMs, endMs));
            } else {
                spans.push(new SpeakerTalkSpan(speaker, turn.startTime, endMs));
            }
        }

        return spans;
    }

    private static getClampedEnd(turn: SpeechTurn, totalDurationMs: number): number {
        return totalDurationMs > 0 ? Math.min(turn.endTime, totalDurationMs) : turn.endTime;
    }

    private static getSpeaker(turn: SpeechTurn): Speaker {
        return turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? Speaker.Therapist : Speaker.Patient;
    }
}
