/**
 * PatientSearchRequest - the scope and size of one patient search pass: the
 * patient whose encounters are searched, the cap of the Passages tab and the
 * optional speaker restriction (null means every voice).
 */
export class PatientSearchRequest {
    public static readonly DEFAULT_TOP_K = 12;

    public constructor(
        public readonly patientId: string,
        public readonly topK: number = PatientSearchRequest.DEFAULT_TOP_K,
        public readonly speakerLabel: string | null = null,
    ) {}
}
