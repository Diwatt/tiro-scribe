/** The grey-zone confirmation card of the analysis follow-up: the closest
 * confirmed subject's name, null while none is suggested. */
export class EncounterAnalysisConfirmation {
    public constructor(public readonly closestPatientName: string | null) {}

    public hasClosestPatient(): boolean {
        return this.closestPatientName !== null;
    }
}
