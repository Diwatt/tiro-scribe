import type { WhisperTurboModeResult } from './WhisperTurboModeResult';

/** Dataclass holding the whole Whisper turbo bench run (all modes). */
export class WhisperTurboBenchmarkResult {
    private constructor(
        public readonly loadLatencyMs: number,
        public readonly encoderBackends: string,
        public readonly stateBackends: string,
        public readonly modes: readonly WhisperTurboModeResult[],
    ) {}

    public static create(
        loadLatencyMs: number,
        encoderBackends: string,
        stateBackends: string,
        modes: readonly WhisperTurboModeResult[],
    ): WhisperTurboBenchmarkResult {
        return new WhisperTurboBenchmarkResult(loadLatencyMs, encoderBackends, stateBackends, modes);
    }
}
