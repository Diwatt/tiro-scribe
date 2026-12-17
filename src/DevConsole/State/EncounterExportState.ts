import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterExport } from '../Export/EncounterExport';
import type { EncounterExportResult } from '../Export/Value/EncounterExportResult';
import { EncounterExportSnapshot } from '../Export/Value/EncounterExportSnapshot';
import { ConsoleNotification, NotificationKind } from '../Value/ConsoleNotification';

/** ViewModel of the encounter export actions: dump the latest, a chosen, or every
 * encounter's live rows to a JSON file under Documents/exports. */
export class EncounterExportState {
    public readonly state$ = observable(new EncounterExportSnapshot());

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly exporter: EncounterExport,
        private readonly logger: AppLogger,
    ) {}

    public async exportLatest(): Promise<void> {
        const encounter = await this.encounterRepository.findLatest();
        if (encounter === null) {
            this.reportError('No encounter to export.');

            return;
        }
        await this.runExport(async () => this.exporter.exportFor([encounter]));
    }

    public async exportEncounter(uuid: string): Promise<void> {
        const encounter = await this.encounterRepository.findOne({ uuid });
        if (encounter === null) {
            this.reportError('No encounter to export.');

            return;
        }
        await this.runExport(async () => this.exporter.exportFor([encounter]));
    }

    public async exportAll(): Promise<void> {
        const encounters = await this.encounterRepository.listAll();
        await this.runExport(async () => this.exporter.exportFor(encounters));
    }

    private async runExport(exportBatch: () => Promise<EncounterExportResult>): Promise<void> {
        this.state$.assign({ error: null, isLoading: true, notification: null });
        try {
            const result = await exportBatch();
            this.state$.assign({
                lastResult: result,
                notification: new ConsoleNotification(result.getSummary(), NotificationKind.Success),
            });
        } catch (error: unknown) {
            this.reportError(`Export failed: ${ErrorMessage.describe(error)}`);
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    private reportError(message: string): void {
        this.state$.assign({ error: message, notification: new ConsoleNotification(message, NotificationKind.Error) });
        this.logger.error('[EncounterExportState] export failed', { message });
    }
}

Container.register(
    EncounterExportState,
    () =>
        new EncounterExportState(
            Container.get(EncounterRepository),
            Container.get(EncounterExport),
            Container.get(AppLogger),
        ),
);
