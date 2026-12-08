import type { ThermalStatusLevel } from 'device-status';
import { ThermalStatus } from './Value/ThermalStatus';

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

    /** The statuses from the coldest to the hottest: the module level codes'
     * order. */
    private static readonly SEVERITY_ORDER: readonly ThermalStatus[] = [
        ThermalStatus.Nominal,
        ThermalStatus.Light,
        ThermalStatus.Moderate,
        ThermalStatus.Severe,
        ThermalStatus.Critical,
        ThermalStatus.Shutdown,
    ];

    public static toThermalStatus(level: ThermalStatusLevel): ThermalStatus {
        const pipelineStatus = ThermalStatusMapper.PIPELINE_STATUS_BY_LEVEL.get(level);
        if (pipelineStatus === undefined) {
            throw new Error(`No pipeline thermal status maps the module level ${level}`);
        }

        return pipelineStatus;
    }

    /** Whether the candidate status is strictly colder than the reference
     * one - a same-level reading is not a drop. */
    public static isColderThan(candidate: ThermalStatus, reference: ThermalStatus): boolean {
        return (
            ThermalStatusMapper.getSeverityRankOf(candidate) < ThermalStatusMapper.getSeverityRankOf(reference)
        );
    }

    private static getSeverityRankOf(status: ThermalStatus): number {
        const rank = ThermalStatusMapper.SEVERITY_ORDER.indexOf(status);
        if (rank < 0) {
            throw new Error(`No severity rank maps the pipeline thermal status ${status}`);
        }

        return rank;
    }
}
