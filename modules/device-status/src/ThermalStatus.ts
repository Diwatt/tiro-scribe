import { ThermalStatusLevel } from './ThermalStatusLevel';

/**
 * Thermal status read by the module: the level and a usable headroom, normalized 0 = cool to
 * 1.0 = the SEVERE threshold. Measured by PowerManager on Android; estimated from the level on
 * iOS, where isHeadroomMeasured is false - never confuse the two downstream.
 */
export class ThermalStatus {
    private static readonly HEADROOM_BY_LEVEL: ReadonlyMap<ThermalStatusLevel, number> = new Map([
        [ThermalStatusLevel.Nominal, 0.0],
        [ThermalStatusLevel.Light, 0.4],
        [ThermalStatusLevel.Moderate, 0.7],
        [ThermalStatusLevel.Severe, 1.0],
        [ThermalStatusLevel.Critical, 1.0],
        [ThermalStatusLevel.Shutdown, 1.0],
    ]);

    private constructor(
        public readonly level: ThermalStatusLevel,
        public readonly headroom: number,
        public readonly isHeadroomMeasured: boolean,
    ) {}

    public static create(level: ThermalStatusLevel, measuredHeadroom: number | null): ThermalStatus {
        if (measuredHeadroom != null) {
            return new ThermalStatus(level, measuredHeadroom, true);
        }

        const estimatedHeadroom = ThermalStatus.HEADROOM_BY_LEVEL.get(level);
        if (estimatedHeadroom === undefined) {
            throw new Error(`No headroom estimate exists for thermal level ${level}`);
        }

        return new ThermalStatus(level, estimatedHeadroom, false);
    }

    public isAtOrAbove(threshold: ThermalStatusLevel): boolean {
        return this.level >= threshold;
    }

    public isSevereOrWorse(): boolean {
        return this.isAtOrAbove(ThermalStatusLevel.Severe);
    }

    public hasHeadroomAbove(threshold: number): boolean {
        return this.headroom > threshold;
    }
}
