import type { WhisperTeacherForcingModeResult } from './WhisperTeacherForcingModeResult';

/** Whole teacher-forcing run: program load time, ExecuTorch backends per method, and one result per mode. */
export class WhisperTeacherForcingResult {
    public constructor(
        public readonly loadMs: number,
        public readonly encoderBackends: string,
        public readonly stateBackends: string,
        public readonly modes: readonly WhisperTeacherForcingModeResult[],
    ) {}
}
