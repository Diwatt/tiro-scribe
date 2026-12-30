import type { EncounterComparabilityIssue } from '@/Pipeline';

/** One reason an encounter is set aside, in the therapist's words. */
export class VoiceIssueView {
    public constructor(
        public readonly issue: EncounterComparabilityIssue,
        public readonly label: string,
    ) {}
}
