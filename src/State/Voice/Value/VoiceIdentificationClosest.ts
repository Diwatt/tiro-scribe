/** Dataclass holding the closest confirmed subject proposed on the voice
 * identification screen: its id and displayed name. */
export class VoiceIdentificationClosest {
    public constructor(
        public readonly patientId: string,
        public readonly patientName: string,
    ) {}
}
