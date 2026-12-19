import { Container } from '@/Core/Container';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { Statistics } from '@/Math';
import type { ThermalStatus } from '../DeviceState/Value/ThermalStatus';
import type { StepJobTiming } from '../Step/Value/StepJobTiming';
import { PassSummaryTuningEvent } from '../TuningLog/Value/PassSummaryTuningEvent';
import { AsrPassTotal } from './Value/AsrPassTotal';

/**
 * AsrPassSummaryBuilder - remembers each transcribed segment's timing per
 * encounter during a worker pass (long-segment RTFs and short-interior
 * warnings counted apart) and builds the pass_summary tuning event from
 * them at encounter completion, exactly once.
 */
export class AsrPassSummaryBuilder {
    private readonly passTotalByEncounter = new Map<string, AsrPassTotal>();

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
        if (timing.shortInteriorWarn) {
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

    /** Takes the recorded pass total of an encounter out (null when nothing
     * was transcribed for it this pass). */
    public takePassTotal(encounterUuid: string): AsrPassTotal | null {
        const passTotal = this.passTotalByEncounter.get(encounterUuid);
        this.passTotalByEncounter.delete(encounterUuid);
        if (passTotal === undefined) {
            return null;
        }

        return passTotal;
    }

    /** Builds the pass_summary event from the taken passTotal, or null when the
     * encounter transcribed nothing this pass. */
    public buildPassSummary(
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
            longSegmentMedianRtf = Statistics.getMedianOf(passTotal.longRtfs);
        }

        return new PassSummaryTuningEvent(
            encounterUuid,
            passTotal.totalAudioMs,
            passTotal.totalAsrMs,
            overallRtf,
            longSegmentMedianRtf,
            passTotal.nbSegments,
            passTotal.nbShortInterior,
            nbStepJobsByThermalStatus,
            finalPauseRatio,
            updatedCalibration,
        );
    }
}

Container.register(AsrPassSummaryBuilder, () => new AsrPassSummaryBuilder());
