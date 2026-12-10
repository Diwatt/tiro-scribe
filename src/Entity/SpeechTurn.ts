import type { MeasuredSpeechEvidence } from './MeasuredSpeechEvidence';
import { SpeechTurnSplit } from './SpeechTurnSplit';

/** One speech unit; raw ASR output. startTime/endTime in milliseconds from
    recording start. speakerLabel stays UNATTRIBUTED_SPEAKER_LABEL until the
    diarization pass, then carries the attribution and its evidence. */
export class SpeechTurn {
    public static readonly UNATTRIBUTED_SPEAKER_LABEL = 'unattributed';
    /** The only named voice: the enrolled therapist. Every other label reads
     * as the patient (the display's binary assumption, the diarizer's own). */
    public static readonly THERAPIST_SPEAKER_LABEL = 'therapist';

    public constructor(
        public id: string,
        public startTime: number,
        public endTime: number,
        public text: string,
        public speakerLabel: string,
        public confidence: number,
        /** BCP-47-ish tag predicted by the multilingual ASR (e.g. 'fr'); null when unknown. */
        public languageTag: string | null = null,
        /** null before the diarization pass; 0-1 attribution reliability afterwards. */
        public speakerConfidence: number | null = null,
        public segmentIndex = 0,
        /** The measured voice vote; null when no vote ran (single phrase, deduced
         * label, replay with no voice). */
        public speakerEvidence: MeasuredSpeechEvidence | null = null,
        /** The diarization label the LLM arbitration overrode; null while the
         * turn still carries the diarized one. Keeps the replay reversible. */
        public diarizedSpeakerLabel: string | null = null,
        /** The turn this one was split from; null while it was never cut. The
         * two children restore the parent exactly. */
        public arbitrationParentId: string | null = null,
    ) {}

    /** The parent restored from its two halves: the text concatenates back to
     * its exact value, the diarized label returns, the arbitration goes. */
    public static restoreFromSplit(halves: readonly SpeechTurn[]): SpeechTurn {
        const ordered = [...halves].sort((first, second) => first.startTime - second.startTime);
        const restored = SpeechTurn.clone(ordered[0] as SpeechTurn);
        restored.id = restored.arbitrationParentId as string;
        restored.endTime = (ordered[ordered.length - 1] as SpeechTurn).endTime;
        restored.text = ordered.map((half) => half.text).join('');
        restored.speakerLabel = restored.diarizedSpeakerLabel ?? restored.speakerLabel;
        restored.diarizedSpeakerLabel = null;
        restored.arbitrationParentId = null;

        return restored;
    }

    /** The same turn cut in two: the parent id goes with the halves, the text
     * splits without losing a character, and only the speaker labels move. */
    public static split(
        turn: SpeechTurn,
        splitAtMs: number,
        firstText: string,
        secondText: string,
        firstSpeaker: string,
        secondSpeaker: string,
    ): SpeechTurnSplit {
        const parentId = turn.arbitrationParentId ?? turn.id;

        return new SpeechTurnSplit(
            SpeechTurn.splitHalf(turn, `${parentId}:a`, turn.startTime, splitAtMs, firstText, firstSpeaker, parentId),
            SpeechTurn.splitHalf(turn, `${parentId}:b`, splitAtMs, turn.endTime, secondText, secondSpeaker, parentId),
        );
    }

    /** The same turn with the LLM arbitration's label: the diarized one stays
     * aside, so a replay or a clear restores it exactly. */
    public static withArbitratedSpeaker(turn: SpeechTurn, speakerLabel: string): SpeechTurn {
        const arbitrated = SpeechTurn.clone(turn);
        arbitrated.diarizedSpeakerLabel = arbitrated.diarizedSpeakerLabel ?? arbitrated.speakerLabel;
        arbitrated.speakerLabel = speakerLabel;

        return arbitrated;
    }

    /** The same turn with the diarization outcome applied: only the speaker
     * fields move. */
    public static withAttribution(
        turn: SpeechTurn,
        speakerLabel: string,
        speakerConfidence: number | null,
        evidence: MeasuredSpeechEvidence | null,
    ): SpeechTurn {
        const attributed = SpeechTurn.clone(turn);
        attributed.speakerLabel = speakerLabel;
        attributed.speakerConfidence = speakerConfidence;
        attributed.speakerEvidence = evidence;

        return attributed;
    }

    /** The arbitration back to the diarized label: text, bounds, confidence and
     * evidence stay - only the overridden label goes. */
    public static withoutArbitration(turn: SpeechTurn): SpeechTurn {
        const restored = SpeechTurn.clone(turn);
        restored.speakerLabel = restored.diarizedSpeakerLabel ?? restored.speakerLabel;
        restored.diarizedSpeakerLabel = null;

        return restored;
    }

    /** The turn back to its pre-diarization state: the text and bounds stay,
     * the speaker identity, its evidence and any arbitration go. */
    public static withoutAttribution(turn: SpeechTurn): SpeechTurn {
        const cleared = SpeechTurn.clone(turn);
        cleared.speakerLabel = SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL;
        cleared.speakerConfidence = null;
        cleared.speakerEvidence = null;
        cleared.diarizedSpeakerLabel = null;

        return cleared;
    }

    /** The ONE place that copies a turn: a plain spread, because a turn is a
     * JSON record - nothing ever calls an instance method on it, and the stored
     * ones are plain objects too. A new field is copied without a code change. */
    private static clone(turn: SpeechTurn): SpeechTurn {
        return { ...turn };
    }

    /** One half of a split: it inherits everything the parent measured, keeps
     * the diarized label aside and remembers the parent id. */
    private static splitHalf(
        turn: SpeechTurn,
        id: string,
        startTime: number,
        endTime: number,
        text: string,
        speakerLabel: string,
        parentId: string,
    ): SpeechTurn {
        const half = SpeechTurn.clone(turn);
        half.id = id;
        half.startTime = startTime;
        half.endTime = endTime;
        half.text = text;
        half.speakerLabel = speakerLabel;
        half.diarizedSpeakerLabel = turn.diarizedSpeakerLabel ?? turn.speakerLabel;
        half.arbitrationParentId = parentId;

        return half;
    }
}
