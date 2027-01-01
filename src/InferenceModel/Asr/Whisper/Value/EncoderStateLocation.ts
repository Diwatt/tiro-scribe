/**
 * EncoderStateLocation - where the two programs of a Whisper bundle sit on
 * disk: the encoder program and the stateful decoder program.
 */
export class EncoderStateLocation {
    public constructor(
        public readonly encoderPath: string,
        public readonly statePath: string,
    ) {}
}
