/** Dataclass holding the loaded data of {@link VoiceIdentificationState}:
 * the encounter recap, the optional closest subject and the naming context. */
export class VoiceIdentificationSnapshot {
    public constructor(
        public readonly encounterTitle: string,
        public readonly durationLabel: string,
        public readonly summaryParagraphs: readonly string[],
        public readonly patientUuid: string | null = null,
        public readonly closestPatientId: string | null = null,
        public readonly closestPatientName: string | null = null,
        public readonly pseudonym: string = '',
        public readonly isProvisional: boolean = false,
        public readonly isLoading = false,
        public readonly isSettled = false,
        public readonly error: string | null = null,
    ) {}

    public hasClosestPatient(): boolean {
        return this.closestPatientId !== null && this.closestPatientName !== null;
    }

    public static createLoading(): VoiceIdentificationSnapshot {
        return new VoiceIdentificationSnapshot('', '', [], null, null, null, '', false, true);
    }

    public static createSettled(): VoiceIdentificationSnapshot {
        return new VoiceIdentificationSnapshot('', '', [], null, null, null, '', false, false, true);
    }

    public static createFailed(error: string): VoiceIdentificationSnapshot {
        return new VoiceIdentificationSnapshot('', '', [], null, null, null, '', false, false, false, error);
    }
}
