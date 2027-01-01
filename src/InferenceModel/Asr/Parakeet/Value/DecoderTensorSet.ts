import type { ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';

/**
 * DecoderTensorSet - the native tensors one Parakeet decoder step reads and
 * writes: the token input, the hidden and cell states with their next values
 * and the prediction output.
 */
export class DecoderTensorSet {
    public constructor(
        public readonly token: ExecuTorchTensor,
        public readonly hidden: ExecuTorchTensor,
        public readonly cell: ExecuTorchTensor,
        public readonly prediction: ExecuTorchTensor,
        public readonly hiddenNext: ExecuTorchTensor,
        public readonly cellNext: ExecuTorchTensor,
    ) {}
}
