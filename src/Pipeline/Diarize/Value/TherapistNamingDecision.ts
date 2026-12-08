/** Why the session stayed unnamed - or that a voice was named. The values
 * are the wire tags of the [VoiceRecognizer] centroid naming log. */
export enum TherapistNamingDecisionKind {
    Named = 'named',
    RejectedByFloor = 'rejected-floor',
    RejectedByMargin = 'rejected-margin',
}

/** TherapistNamingDecision - the naming verdict for the session's voices:
 * which voice it determined to be the therapist (null when doubt wins) and
 * why a session stayed unnamed - the naming floor or the naming margin. */
export class TherapistNamingDecision {
    public constructor(
        public readonly kind: TherapistNamingDecisionKind,
        public readonly therapistVoiceIndex: number | null,
    ) {}

    public static named(therapistVoiceIndex: number): TherapistNamingDecision {
        return new TherapistNamingDecision(TherapistNamingDecisionKind.Named, therapistVoiceIndex);
    }

    public static rejectedByFloor(): TherapistNamingDecision {
        return new TherapistNamingDecision(TherapistNamingDecisionKind.RejectedByFloor, null);
    }

    public static rejectedByMargin(): TherapistNamingDecision {
        return new TherapistNamingDecision(TherapistNamingDecisionKind.RejectedByMargin, null);
    }
}
