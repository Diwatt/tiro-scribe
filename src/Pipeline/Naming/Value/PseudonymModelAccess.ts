import type { ModelConfigResolver } from '@/InferenceModel';
import type { SystemDeviceStateReader } from '../../DeviceState/SystemDeviceStateReader';
import type { ModelCache } from '../../ModelLoading/ModelCache';
import type { PipelineActivity } from '../../Orchestration/PipelineActivity';

/**
 * PseudonymModelAccess - the collaborators that decide whether the local LLM
 * may load for a name suggestion: install lookup, cache loading, device
 * memory and what the pipeline is doing.
 */
export class PseudonymModelAccess {
    public constructor(
        public readonly modelConfigResolver: ModelConfigResolver,
        public readonly modelCache: ModelCache,
        public readonly deviceStateReader: SystemDeviceStateReader,
        public readonly pipelineActivity: PipelineActivity,
    ) {}
}
