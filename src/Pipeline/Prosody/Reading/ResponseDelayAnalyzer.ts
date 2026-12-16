import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import { ResponseDelaySummary } from '../Measure/Value/ResponseDelaySummary';
import type { MergedTurn } from '../MergedTurn/Value/MergedTurn';
import type { VoiceActivityTrace } from '../Quality/Value/VoiceActivityTrace';

/**
 * ResponseDelayAnalyzer - the response latencies of one encounter: every
 * retained therapist merged turn followed by a retained patient merged turn,
 * from the last voiced end inside the therapist merged turn to the first voiced
 * start inside the patient merged turn. Negative overlaps yield no sample.
 */
export class ResponseDelayAnalyzer {
    public analyze(mergedTurns: readonly MergedTurn[], trace: VoiceActivityTrace): ResponseDelaySummary | null {
        const delays = this.getDelaysOf(mergedTurns, trace);
        if (delays.length === 0) {
            return null;
        }

        return new ResponseDelaySummary(
            Statistics.getMedianOf(delays),
            Statistics.getPercentileOf(delays, 90),
            delays.length,
        );
    }

    private getDelaysOf(mergedTurns: readonly MergedTurn[], trace: VoiceActivityTrace): number[] {
        const delays: number[] = [];
        for (let index = 1; index < mergedTurns.length; index++) {
            const previous = mergedTurns[index - 1] as MergedTurn;
            const current = mergedTurns[index] as MergedTurn;
            const delayMs = this.measureDelay(previous, current, trace);
            if (delayMs !== null) {
                delays.push(delayMs);
            }
        }

        return delays;
    }

    private measureDelay(
        previous: MergedTurn,
        current: MergedTurn,
        trace: VoiceActivityTrace,
    ): number | null {
        if (!this.isAnswerPair(previous, current)) {
            return null;
        }
        const therapistEndMs = trace.getLastVoicedEndMsIn(previous.startTime, previous.endTime);
        const patientStartMs = trace.getFirstVoicedStartMsIn(current.startTime, current.endTime);
        if (therapistEndMs === null || patientStartMs === null || patientStartMs < therapistEndMs) {
            return null;
        }

        return patientStartMs - therapistEndMs;
    }

    private isAnswerPair(previous: MergedTurn, current: MergedTurn): boolean {
        return previous.isRetainedTherapist() && current.isRetainedPatient();
    }
}

Container.register(ResponseDelayAnalyzer, () => new ResponseDelayAnalyzer());
