import type { PauseInterval } from '../../MergedTurn/Value/PauseInterval';

/** PauseReading - the encounter's spoken time and the patient pauses counted against it. */
export class PauseReading {
    public constructor(
        public readonly pauses: readonly PauseInterval[],
        public readonly spokenMs: number,
    ) {}
}
