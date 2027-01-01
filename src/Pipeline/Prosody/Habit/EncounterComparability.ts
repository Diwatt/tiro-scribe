import { Container } from '@/Core/Container';
import { ProsodyStep } from '../../Step/ProsodyStep';
import type { EncounterProsodyMeasurement } from '../Reading/Value/EncounterProsodyMeasurement';
import { EncounterComparabilityIssue } from './Value/EncounterComparabilityIssue';

/**
 * EncounterComparability - the single rule deciding whether an encounter joins
 * the patient's habit: current measures, same non-empty device, enough voiced
 * speech and a measurable, quiet enough room. History and Voice tab both read it.
 */
export class EncounterComparability {
    public static readonly MIN_SIGNAL_TO_NOISE_DB = 12;
    public static readonly MIN_SPOKEN_MS = 180_000;

    public getIssues(reading: EncounterProsodyMeasurement, habitDeviceModel: string): EncounterComparabilityIssue[] {
        const issues: EncounterComparabilityIssue[] = [];
        if (!this.hasSupportedMeasures(reading)) {
            issues.push(EncounterComparabilityIssue.OutdatedMeasures);
        }
        if (
            reading.timeline.spokenMs < EncounterComparability.MIN_SPOKEN_MS ||
            !reading.turnCoverage.hasSufficientVoicedCoverage
        ) {
            issues.push(EncounterComparabilityIssue.NotEnoughSpeech);
        }
        if (reading.provenance.signalToNoiseDb === null) {
            issues.push(EncounterComparabilityIssue.UnmeasurableNoiseFloor);
        } else if (reading.provenance.signalToNoiseDb < EncounterComparability.MIN_SIGNAL_TO_NOISE_DB) {
            issues.push(EncounterComparabilityIssue.NoisyRoom);
        }
        if (
            reading.provenance.deviceModel === '' ||
            (habitDeviceModel !== '' && reading.provenance.deviceModel !== habitDeviceModel)
        ) {
            issues.push(EncounterComparabilityIssue.OtherDevice);
        }

        return issues;
    }

    public isComparable(candidate: EncounterProsodyMeasurement, current: EncounterProsodyMeasurement): boolean {
        if (candidate.provenance.modelVersion !== current.provenance.modelVersion) {
            return false;
        }

        return (
            this.getIssues(candidate, current.provenance.deviceModel).length === 0 &&
            this.getIssues(current, current.provenance.deviceModel).length === 0
        );
    }

    private hasSupportedMeasures(reading: EncounterProsodyMeasurement): boolean {
        return reading.provenance.dspVersion === ProsodyStep.DSP_VERSION && reading.provenance.modelVersion !== '';
    }
}

Container.register(EncounterComparability, () => new EncounterComparability());
