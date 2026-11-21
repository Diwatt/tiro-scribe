import type { ThermalStatusLevel } from 'device-status';
import { ThermalStatus } from './ThermalStatus';

/**
 * ThermalStatusMapper - maps the device-status module's level codes onto the
 * pipeline's ThermalStatus enum. The codes are the same severities in the same
 * order; the pipeline enum keeps its own vocabulary so the policy never
 * depends on the native module's types.
 */
export class ThermalStatusMapper {
    private static readonly PIPELINE_STATUS_BY_LEVEL: ReadonlyMap<ThermalStatusLevel, ThermalStatus> = new Map([
        [0, ThermalStatus.Nominal],
        [1, ThermalStatus.Light],
        [2, ThermalStatus.Moderate],
        [3, ThermalStatus.Severe],
        [4, ThermalStatus.Critical],
        [5, ThermalStatus.Shutdown],
    ]);

    public static toThermalStatus(level: ThermalStatusLevel): ThermalStatus {
        const pipelineStatus = ThermalStatusMapper.PIPELINE_STATUS_BY_LEVEL.get(level);
        if (pipelineStatus === undefined) {
            throw new Error(`No pipeline thermal status maps the module level ${level}`);
        }

        return pipelineStatus;
    }
}
