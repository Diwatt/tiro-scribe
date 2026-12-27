/** Grey-zone confirmation data of one provisional encounter: the provisional
 * patient to confirm or reassign and, when unique, the closest confirmed subject. */
export class EncounterAnalysisConfirmation {
    public constructor(
        public readonly provisionalPatientId: string,
        public readonly closestPatientId: string | null,
        public readonly closestPatientName: string | null,
    ) {}

    public hasClosestPatient(): boolean {
        return this.closestPatientId !== null && this.closestPatientName !== null;
    }
}
