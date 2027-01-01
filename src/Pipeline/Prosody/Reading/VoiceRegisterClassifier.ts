import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import { ProsodyMeasurePolicy } from '../Measure/Value/ProsodyMeasurePolicy';
import { RegisterClassification } from './Value/RegisterClassification';
import { VoiceRegister } from './Value/VoiceRegister';
import { VoiceRegisterDistribution } from './Value/VoiceRegisterDistribution';
import type { VoiceRegisterUnitInput } from './Value/VoiceRegisterUnitInput';

/**
 * VoiceRegisterClassifier - files each retained patient turn into one observable
 * register by an explicit cascade over tempo, pauses and modulation, then shares
 * the encounter's phonation time between registers. Thresholds live in
 * ProsodyMeasurePolicy and stay provisional until recalibrated on real sessions.
 */
export class VoiceRegisterClassifier {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    /** Phonation-weighted register distribution, or null when no turn carries a register. */
    public classify(units: readonly VoiceRegisterUnitInput[]): VoiceRegisterDistribution | null {
        const phonationByRegistry = new Map<VoiceRegister, number>();
        let nbClassifiedTurns = 0;
        let nbMixedTurns = 0;
        let nbExcludedTurns = 0;
        const periodicityValues: number[] = [];
        const periodicityWeights: number[] = [];
        for (const unit of units) {
            const registry = this.getRegistry(unit);
            if (registry === null) {
                nbExcludedTurns += 1;
                continue;
            }
            phonationByRegistry.set(registry, (phonationByRegistry.get(registry) ?? 0) + unit.phonationMs);
            if (registry === VoiceRegister.Mixed) {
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
        const percentOf = (registry: VoiceRegister): number =>
            ((phonationByRegistry.get(registry) ?? 0) / totalPhonationMs) * 100;
        const medianPeriodicity =
            periodicityValues.length > 0 ? Statistics.getWeightedMedian(periodicityValues, periodicityWeights) : null;

        return new VoiceRegisterDistribution(
            percentOf(VoiceRegister.Fluent),
            percentOf(VoiceRegister.Activated),
            percentOf(VoiceRegister.Slow),
            percentOf(VoiceRegister.Fragmented),
            percentOf(VoiceRegister.Mixed),
            new RegisterClassification(nbClassifiedTurns, nbMixedTurns, nbExcludedTurns),
            medianPeriodicity !== null && medianPeriodicity < this.policy.lowVoiceRegularityDb,
        );
    }

    /** One turn's register, or null when the turn is excluded (too short, or no syllable count). */
    private getRegistry(unit: VoiceRegisterUnitInput): VoiceRegister | null {
        const articulationRate = unit.getArticulationRate();
        if (unit.phonationMs < this.policy.registerThreshold.minRegistryPhonationMs || articulationRate === null) {
            return null;
        }
        if (unit.pitchVariabilitySt === null) {
            return VoiceRegister.Mixed;
        }
        const pauseRatio = this.getPauseRatio(unit);
        if (pauseRatio >= this.policy.registerThreshold.fragmentedPauseRatio) {
            return VoiceRegister.Fragmented;
        }
        if (
            articulationRate >= this.policy.registerThreshold.activatedMinArticulationRate &&
            unit.pitchVariabilitySt >= this.policy.registerThreshold.activatedMinPitchVariabilitySt
        ) {
            return VoiceRegister.Activated;
        }
        if (
            articulationRate <= this.policy.registerThreshold.slowMaxArticulationRate ||
            (unit.pitchVariabilitySt <= this.policy.registerThreshold.slowMaxPitchVariabilitySt &&
                pauseRatio >= this.policy.registerThreshold.slowMinPauseRatio)
        ) {
            return VoiceRegister.Slow;
        }

        return VoiceRegister.Fluent;
    }

    /** Share of the turn spent in real pauses (over 200 ms, at most 30 s) over phonation plus those pauses. */
    private getPauseRatio(unit: VoiceRegisterUnitInput): number {
        let pauseMs = 0;
        for (const durationMs of unit.pauseDurationsMs) {
            if (this.policy.isRealPause(durationMs)) {
                pauseMs += durationMs;
            }
        }

        return pauseMs / (unit.phonationMs + pauseMs);
    }
}

Container.register(VoiceRegisterClassifier, () => new VoiceRegisterClassifier(Container.get(ProsodyMeasurePolicy)));
