import type { ScenarioSession } from './ScenarioSession';

/** One guest of the scenario pack: its label and its sessions in manifest order. */
export class ScenarioGuest {
    public constructor(
        public readonly id: string,
        public readonly label: string,
        public readonly sessions: readonly ScenarioSession[],
    ) {}
}
