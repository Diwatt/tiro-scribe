import type { TimeRange } from '../Value/TimeRange';

/** One therapist enrollment capture: its recording and the range to read
 * (the whole file in practice). */
export class EnrollmentRecording {
    public constructor(
        public readonly recordingPath: string,
        public readonly voiceRange: TimeRange,
    ) {}
}
