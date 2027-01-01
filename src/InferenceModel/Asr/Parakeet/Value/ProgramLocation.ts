/**
 * ProgramLocation - where the three programs of a Parakeet bundle sit on disk:
 * the encoder, the decoder step and the joint network.
 */
export class ProgramLocation {
    public constructor(
        public readonly encoderPath: string,
        public readonly decoderPath: string,
        public readonly jointPath: string,
    ) {}
}
