import { Speaker } from '@/Components/Primitives';
import { SpeechTurn } from '@/Entity';
import { SpeakerTalk } from './SpeakerTalk';
import { SpeakerTalkSpan } from './SpeakerTalkSpan';

/**
 * SpeakerTalkTimeline - the fiche's speaking-time facts, read from the stored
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
    public getLeftPercentOf(span: SpeakerTalkSpan): number {
        if (this.totalDurationMs <= 0) {
            return 0;
        }

        return (span.startMs / this.totalDurationMs) * 100;
    }

    /** The span's width as a percent of the encounter time base (0 on an
     * empty base, negative on a degenerate span). */
    public getWidthPercentOf(span: SpeakerTalkSpan): number {
        if (this.totalDurationMs <= 0) {
            return 0;
        }

        return ((span.endMs - span.startMs) / this.totalDurationMs) * 100;
    }

    /** False only when the transcript carries no turn at all: the bar and the
     * rows hide instead of showing zeros. */
    public isEmpty(): boolean {
        return this.patient.nbTurns === 0 && this.therapist.nbTurns === 0;
    }

    public static of(speechTurns: readonly SpeechTurn[], totalDurationMs: number): SpeakerTalkTimeline {
        const patient = SpeakerTalkTimeline.getTalkOf(speechTurns, Speaker.Patient);
        const therapist = SpeakerTalkTimeline.getTalkOf(speechTurns, Speaker.Therapist);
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

    private static getTalkOf(speechTurns: readonly SpeechTurn[], speaker: Speaker): SpeakerTalk {
        let spokenMs = 0;
        let nbTurns = 0;
        for (const turn of speechTurns) {
            if (SpeakerTalkTimeline.getSpeakerOf(turn) !== speaker) {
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
            const endMs = SpeakerTalkTimeline.getClampedEndOf(turn, totalDurationMs);
            const last = spans[spans.length - 1];
            const speaker = SpeakerTalkTimeline.getSpeakerOf(turn);
            if (last !== undefined && last.speaker === speaker) {
                spans[spans.length - 1] = new SpeakerTalkSpan(speaker, last.startMs, Math.max(last.endMs, endMs));
            } else {
                spans.push(new SpeakerTalkSpan(speaker, turn.startTime, endMs));
            }
        }

        return spans;
    }

    private static getClampedEndOf(turn: SpeechTurn, totalDurationMs: number): number {
        return totalDurationMs > 0 ? Math.min(turn.endTime, totalDurationMs) : turn.endTime;
    }

    private static getSpeakerOf(turn: SpeechTurn): Speaker {
        return turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? Speaker.Therapist : Speaker.Patient;
    }
}
