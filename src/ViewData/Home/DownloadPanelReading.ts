import type { DownloadPanelAction } from './DownloadPanelAction';

/** The home download panel content: title, detail, optional bar and optional action. */
export class DownloadPanelReading {
    public constructor(
        public readonly title: string,
        public readonly detail: string,
        public readonly progress: number | null,
        public readonly action: DownloadPanelAction,
        public readonly actionLabel: string | null,
    ) {}
}
