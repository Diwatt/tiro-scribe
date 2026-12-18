import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { VoiceRegistry } from './Value/VoiceRegistry';
import { VoiceRegistryDistribution } from './Value/VoiceRegistryDistribution';
import type { VoiceRegistryUnitInput } from './Value/VoiceRegistryUnitInput';

/**
 * VoiceRegistryClassifier - files each retained patient turn into one
 * observable register by an explicit cascade over tempo, pauses and
 * modulation, then shares the encounter's phonation time between registers.
 * Thresholds live in ProsodyMeasurePolicy and are provisional (French bench,
 * Lot A/D) until recalibrated on real sessions; the badge is an overlay.
 */
export class VoiceRegistryClassifier {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    /** Phonation-weighted register distribution, or null when no turn carries a register. */
    public classify(units: readonly VoiceRegistryUnitInput[]): VoiceRegistryDistribution | null {
        const phonationByRegistry = new Map<VoiceRegistry, number>();
        let nbClassifiedTurns = 0;
        let nbMixedTurns = 0;
        let nbExcludedTurns = 0;
        const periodicityValues: number[] = [];
        const periodicityWeights: number[] = [];
        for (const unit of units) {
            const registry = this.getRegistryOf(unit);
            if (registry === null) {
                nbExcludedTurns += 1;
                continue;
            }
            phonationByRegistry.set(registry, (phonationByRegistry.get(registry) ?? 0) + unit.phonationMs);
            if (registry === VoiceRegistry.Mixed) {
                nbMixedTurns += 1;
            } else {
                nbClassifiedTurns += 1;
            }
            if (unit.voicePeriodicityDb !== null) {
                periodicityValues.push(unit.voicePeriodicityDb);
                periodicityWeights.push(unit.phonationMs);
            }
        }
        const totalPhonationMs = [...phonationByRegistry.values()].reduce((sum, phonationMs) => sum + phonationMs, 0);
        if (totalPhonationMs <= 0) {
            return null;
        }
        const percentOf = (registry: VoiceRegistry): number =>
            ((phonationByRegistry.get(registry) ?? 0) / totalPhonationMs) * 100;
        const medianPeriodicity =
            periodicityValues.length > 0 ? Statistics.getWeightedMedianOf(periodicityValues, periodicityWeights) : null;

        return new VoiceRegistryDistribution(
            percentOf(VoiceRegistry.Fluent),
            percentOf(VoiceRegistry.Activated),
            percentOf(VoiceRegistry.Slow),
            percentOf(VoiceRegistry.Fragmented),
            percentOf(VoiceRegistry.Mixed),
            nbClassifiedTurns,
            nbMixedTurns,
            nbExcludedTurns,
            medianPeriodicity !== null && medianPeriodicity < this.policy.lowVoiceRegularityDb,
        );
    }

    /** One turn's register, or null when the turn is excluded (too short, or no syllable count). */
    private getRegistryOf(unit: VoiceRegistryUnitInput): VoiceRegistry | null {
        const articulationRate = unit.getArticulationRate();
        if (unit.phonationMs < this.policy.minRegistryPhonationMs || articulationRate === null) {
            return null;
        }
        if (unit.pitchVariabilitySt === null) {
            return VoiceRegistry.Mixed;
        }
        const pauseRatio = this.getPauseRatioOf(unit);
        if (pauseRatio >= this.policy.fragmentedPauseRatio) {
            return VoiceRegistry.Fragmented;
        }
        if (
            articulationRate >= this.policy.activatedMinArticulationRate &&
            unit.pitchVariabilitySt >= this.policy.activatedMinPitchVariabilitySt
        ) {
            return VoiceRegistry.Activated;
        }
        if (
            articulationRate <= this.policy.slowMaxArticulationRate ||
            (unit.pitchVariabilitySt <= this.policy.slowMaxPitchVariabilitySt &&
                pauseRatio >= this.policy.slowMinPauseRatio)
        ) {
            return VoiceRegistry.Slow;
        }

        return VoiceRegistry.Fluent;
    }

    /** Share of the turn spent in real pauses (over 200 ms, at most 30 s) over phonation plus those pauses. */
    private getPauseRatioOf(unit: VoiceRegistryUnitInput): number {
        let pauseMs = 0;
        for (const durationMs of unit.pauseDurationsMs) {
            if (this.policy.isRealPause(durationMs)) {
                pauseMs += durationMs;
            }
        }

        return pauseMs / (unit.phonationMs + pauseMs);
    }
}

Container.register(VoiceRegistryClassifier, () => new VoiceRegistryClassifier(Container.get(ProsodyMeasurePolicy)));
