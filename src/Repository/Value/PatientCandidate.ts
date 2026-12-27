import type { Patient } from '@/Entity/Patient';

/** One confirmed patient whose stored biocode clears the multi-session floor. */
export class PatientCandidate {
    public constructor(
        public readonly patient: Patient,
        public readonly similarity: number,
    ) {}
}
