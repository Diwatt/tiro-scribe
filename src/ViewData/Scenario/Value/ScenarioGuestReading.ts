/** One guest row of the scenario loader: its sessions span and its ingestion action. */
export class ScenarioGuestReading {
    public constructor(
        public readonly id: string,
        public readonly label: string,
        public readonly detail: string,
        public readonly actionLabel: string,
        public readonly isDone: boolean,
    ) {}
}
