import type { ExecuTorchDType } from '@/InferenceModel/ExecuTorch/ExecuTorchProgramSchema';

/**
 * WhisperModelContract – The validated tensor contract of a Whisper
 * encoder/state program pair: the dtypes and shapes the encoder and decoder
 * allocate against, read from the declared schemas by WhisperContractReader.
 */
export class WhisperModelContract {
    public static readonly ENCODER_METHOD = 'forward';
    public static readonly FILL_METHOD = 'fill_cross_kv';
    public static readonly STEP_METHOD = 'decode_step';
    /** Legacy marker of the pre-17/11 export (token choice in-graph): such a
     * bundle is refused, the choice lives in TypeScript. */
    public static readonly POLICY_METHOD = 'decode_step_policy';

    public constructor(
        public readonly encodingsDtype: ExecuTorchDType,
        public readonly encodingsShape: readonly number[],
        public readonly nbMemorySlots: number,
        public readonly scoresShape: readonly number[],
    ) {}
}
