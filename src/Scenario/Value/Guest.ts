import type { Session } from './Session';

/** One guest of the scenario pack: its label and its sessions in manifest order. */
export class Guest {
    public constructor(
        public readonly id: string,
        public readonly label: string,
        public readonly sessions: readonly Session[],
    ) {}
}
