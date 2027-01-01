import type { ParakeetDecoder } from '../ParakeetDecoder';
import type { ParakeetEncoder } from '../ParakeetEncoder';
import type { ParakeetJoint } from '../ParakeetJoint';
import type { ExecuTorchProgramSet } from './ExecuTorchProgramSet';
import type { ParakeetModelContract } from './ParakeetModelContract';

/**
 * ParakeetLoadedModel - the resources of one loaded Parakeet bundle: the
 * programs it owns, the contract validated from them, the encoder/decoder/joint
 * composed over it and the native threadpool size they report.
 */
export class ParakeetLoadedModel {
    public constructor(
        public readonly contract: ParakeetModelContract,
        public readonly decoder: ParakeetDecoder,
        public readonly encoder: ParakeetEncoder,
        public readonly joint: ParakeetJoint,
        public readonly programSet: ExecuTorchProgramSet,
        public readonly runtimeThreadCount: number | null,
    ) {}
}
