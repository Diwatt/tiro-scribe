import type { ConsoleNotification } from '../../Value/ConsoleNotification';
import type { EncounterExportResult } from './EncounterExportResult';

/** Observable state of {@link EncounterExportState}. */
export class EncounterExportSnapshot {
    public constructor(
        public readonly isLoading: boolean = false,
        public readonly lastResult: EncounterExportResult | null = null,
        public readonly error: string | null = null,
        public readonly notification: ConsoleNotification | null = null,
    ) {}
}
