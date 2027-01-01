import type { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';

/**
 * ExecuTorchProgramSet - the three programs of one loaded Parakeet bundle: the
 * encoder, the decoder step and the joint network.
 */
export class ExecuTorchProgramSet {
    public constructor(
        public readonly encoder: ExecuTorchProgram,
        public readonly decoder: ExecuTorchProgram,
        public readonly joint: ExecuTorchProgram,
    ) {}
}
