import type { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch';
import type { WhisperDecoder } from '../WhisperDecoder';
import type { WhisperEncoder } from '../WhisperEncoder';
import type { WhisperModelContract } from './WhisperModelContract';

/**
 * WhisperLoadedModel – The resources of one loaded Whisper pair: the two
 * programs it owns, the contract validated from them, the encoder/decoder
 * composed over it and the native threadpool size they report.
 */
export class WhisperLoadedModel {
    public constructor(
        public readonly contract: WhisperModelContract,
        public readonly decoder: WhisperDecoder,
        public readonly encoder: WhisperEncoder,
        public readonly encoderProgram: ExecuTorchProgram,
        public readonly runtimeThreadCount: number | null,
        public readonly stateProgram: ExecuTorchProgram,
    ) {}
}
