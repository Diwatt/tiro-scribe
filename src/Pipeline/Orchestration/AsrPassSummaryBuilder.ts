import { Container } from '@/Core/Container';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { Statistics } from '@/Math';
import type { ThermalStatus } from '../DeviceState/Value/ThermalStatus';
import type { StepJobTiming } from '../Step/Value/StepJobTiming';
import type { PassReport } from '../Throttle/Value/PassReport';
import { PassAsrSummary } from '../TuningLog/Value/PassAsrSummary';
import { PassSummaryTuningEvent } from '../TuningLog/Value/PassSummaryTuningEvent';
import { AsrPassTotal } from './Value/AsrPassTotal';

/**
 * AsrPassSummaryBuilder - remembers each transcribed segment's timing per
 * encounter during a worker pass (long-segment RTFs and short-interior
 * warnings counted apart) and builds the pass_summary tuning events at pass
 * end, once the throttle folded the profile.
 */
export class AsrPassSummaryBuilder {
    private readonly passTotalByEncounter = new Map<string, AsrPassTotal>();
    private readonly completedEncounterUuids: string[] = [];

    /** Records one segment timing; timings without audio/transcribe durations
     * (every non-ASR step) are ignored. */
    public add(timing: StepJobTiming): void {
        if (timing.audioDurationMs === null || timing.transcribeMs === null || timing.encounterUuid === null) {
            return;
        }
        const previous = this.passTotalByEncounter.get(timing.encounterUuid);
        const longRtfs = [...(previous?.longRtfs ?? [])];
        if (timing.audioDurationMs >= 15_000 && timing.rtf !== null) {
            longRtfs.push(timing.rtf);
        }
        let nbShortInterior = previous?.nbShortInterior ?? 0;
        if (timing.place.shortInteriorWarn) {
            nbShortInterior += 1;
        }
        this.passTotalByEncounter.set(
            timing.encounterUuid,
            new AsrPassTotal(
                (previous?.totalAudioMs ?? 0) + timing.audioDurationMs,
                (previous?.totalAsrMs ?? 0) + timing.transcribeMs,
                (previous?.nbSegments ?? 0) + 1,
                longRtfs,
                nbShortInterior,
            ),
        );
    }

    /** The encounter finished every queued step: its summary waits for the
     * pass end so the calibration carries the folded profile. */
    public markEncounterCompleted(encounterUuid: string): void {
        this.completedEncounterUuids.push(encounterUuid);
    }

    /** Builds one pass_summary per encounter completed in this pass from the
     * folded pass report; encounters that transcribed nothing yield none. */
    public buildCompletedPassSummaries(report: PassReport): PassSummaryTuningEvent[] {
        const completedEncounterUuids = this.completedEncounterUuids.splice(0);
        if (completedEncounterUuids.length === 0) {
            return [];
        }
        const summaries: PassSummaryTuningEvent[] = [];
        for (const encounterUuid of completedEncounterUuids) {
            const passSummary = this.buildPassSummary(
                encounterUuid,
                report.nbStepJobsByThermalStatus,
                report.lastCooldownFactor,
                report.calibration,
            );
            if (passSummary !== null) {
                summaries.push(passSummary);
            }
        }

        return summaries;
    }

    /** Takes the recorded pass total of an encounter out (null when nothing
     * was transcribed for it this pass). */
    private takePassTotal(encounterUuid: string): AsrPassTotal | null {
        const passTotal = this.passTotalByEncounter.get(encounterUuid);
        this.passTotalByEncounter.delete(encounterUuid);
        if (passTotal === undefined) {
            return null;
        }

        return passTotal;
    }

    /** Builds the pass_summary event from the taken passTotal, or null when the
     * encounter transcribed nothing this pass. */
    private buildPassSummary(
        encounterUuid: string,
        nbStepJobsByThermalStatus: Readonly<Record<ThermalStatus, number>>,
        finalPauseRatio: number,
        updatedCalibration: AdaptiveDutyCycleCalibration,
    ): PassSummaryTuningEvent | null {
        const passTotal = this.takePassTotal(encounterUuid);
        if (passTotal === null || passTotal.nbSegments === 0) {
            return null;
        }
        let overallRtf: number | null = null;
        if (passTotal.totalAudioMs > 0) {
            overallRtf = Math.round((passTotal.totalAsrMs / passTotal.totalAudioMs) * 1000) / 1000;
        }
        let longSegmentMedianRtf: number | null = null;
        if (passTotal.longRtfs.length > 0) {
            longSegmentMedianRtf = Statistics.getMedian(passTotal.longRtfs);
        }

        return new PassSummaryTuningEvent(
            encounterUuid,
            new PassAsrSummary(
                passTotal.totalAudioMs,
                passTotal.totalAsrMs,
                overallRtf,
                longSegmentMedianRtf,
                passTotal.nbSegments,
                passTotal.nbShortInterior,
            ),
            nbStepJobsByThermalStatus,
            finalPauseRatio,
            updatedCalibration,
        );
    }
}

Container.register(AsrPassSummaryBuilder, () => new AsrPassSummaryBuilder());
