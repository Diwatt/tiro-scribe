/**
 * ParakeetModelContract - the validated tensor shapes of one Parakeet bundle
 * (encoder, decoder step and joint), read from the declared program schemas by
 * ParakeetContractReader.
 */
export class ParakeetModelContract {
    public static readonly FORWARD_METHOD = 'forward';

    public constructor(
        public readonly encoderInputShape: readonly number[],
        public readonly encoderOutputShape: readonly number[],
        public readonly hiddenStateShape: readonly number[],
        public readonly predictionShape: readonly number[],
        public readonly jointOutputShape: readonly number[],
    ) {}
}
