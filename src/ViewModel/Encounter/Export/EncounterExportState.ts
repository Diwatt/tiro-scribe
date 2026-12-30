import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary, Transcription } from '@/Entity';
import { EncounterNotFoundException, SharingUnavailableException } from '@/Exception';
import { Localization } from '@/Localization';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterDocumentExporter } from '@/ViewModel/Encounter/Export/EncounterDocumentExporter';
import { EncounterExportFormat, EncounterExportOptions } from '@/ViewModel/Encounter/Export/Value/EncounterExportOptions';
import { ErrorMessage } from '@/Exception';

/** EncounterExportState - the export sheet: chosen format and sections, the
 * share in flight and the failure notice, fed by the encounter's stored data. */
export class EncounterExportState {
    public readonly format$: Observable<EncounterExportFormat> = observable(EncounterExportFormat.Pdf);
    public readonly isTranscriptAvailable$: Observable<boolean> = observable(false);
    public readonly isSummaryAvailable$: Observable<boolean> = observable(false);
    public readonly hasTranscript$: Observable<boolean> = observable(false);
    public readonly hasSummary$: Observable<boolean> = observable(false);
    public readonly hasMetadata$: Observable<boolean> = observable(false);
    public readonly isBusy$: Observable<boolean> = observable(false);
    public readonly error$: Observable<string | null> = observable<string | null>(null);

    private encounter: Encounter | null = null;
    private transcription: Transcription | null = null;
    private summary: EncounterSummary | null = null;

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly exporter: EncounterDocumentExporter,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {}

    public hasSelection(): boolean {
        const hasTranscript = this.hasTranscript$.get() && this.isTranscriptAvailable$.get();
        const hasSummary = this.hasSummary$.get() && this.isSummaryAvailable$.get();

        return hasTranscript || hasSummary || this.hasMetadata$.get();
    }

    public async load(encounterUuid: string): Promise<void> {
        this.reset();
        try {
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter === null) {
                throw new EncounterNotFoundException(encounterUuid);
            }
            const transcription = await this.encounterRepository.findTranscription(encounter);
            const summary = await this.encounterRepository.findEncounterSummary(encounterUuid);
            this.encounter = encounter;
            this.transcription = transcription;
            this.summary = summary;
            const isTranscriptAvailable = transcription !== null && transcription.getSpeechTurns().length > 0;
            const isSummaryAvailable = summary?.isComplete === true;
            this.isTranscriptAvailable$.set(isTranscriptAvailable);
            this.isSummaryAvailable$.set(isSummaryAvailable);
            this.hasTranscript$.set(isTranscriptAvailable);
            this.hasSummary$.set(isSummaryAvailable);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error$.set(this.localization.getLL().exportSheet.loadFailed());
            this.logger.error('[EncounterExportState] load failed', { encounterUuid, message });
        }
    }

    public selectFormat(format: EncounterExportFormat): void {
        this.format$.set(format);
    }

    public setHasMetadata(isOn: boolean): void {
        this.hasMetadata$.set(isOn);
    }

    public setHasSummary(isOn: boolean): void {
        this.hasSummary$.set(isOn && this.isSummaryAvailable$.get());
    }

    public setHasTranscript(isOn: boolean): void {
        this.hasTranscript$.set(isOn && this.isTranscriptAvailable$.get());
    }

    public async share(): Promise<void> {
        if (this.isBusy$.get() || this.encounter === null || !this.hasSelection()) {
            return;
        }
        this.isBusy$.set(true);
        this.error$.set(null);
        try {
            const options = new EncounterExportOptions(
                this.format$.get(),
                this.hasTranscript$.get(),
                this.hasSummary$.get(),
                this.hasMetadata$.get(),
            );
            await this.exporter.share(this.encounter, this.transcription, this.summary, options);
        } catch (error: unknown) {
            this.error$.set(this.getErrorMessage(error));
            this.logFailure(error);
        } finally {
            this.isBusy$.set(false);
        }
    }

    private getErrorMessage(error: unknown): string {
        if (error instanceof SharingUnavailableException) {
            return this.localization.getLL().exportSheet.shareUnavailable();
        }

        return this.localization.getLL().exportSheet.shareFailed();
    }

    private logFailure(error: unknown): void {
        if (error instanceof SharingUnavailableException) {
            this.logger.warn('[EncounterExportState] sharing unavailable');

            return;
        }
        const message = ErrorMessage.describe(error);
        this.logger.error('[EncounterExportState] share failed', { message });
    }

    private reset(): void {
        this.format$.set(EncounterExportFormat.Pdf);
        this.isTranscriptAvailable$.set(false);
        this.isSummaryAvailable$.set(false);
        this.hasTranscript$.set(false);
        this.hasSummary$.set(false);
        this.hasMetadata$.set(false);
        this.isBusy$.set(false);
        this.error$.set(null);
        this.encounter = null;
        this.transcription = null;
        this.summary = null;
    }
}

Container.register(
    EncounterExportState,
    () =>
        new EncounterExportState(
            Container.get(EncounterRepository),
            Container.get(EncounterDocumentExporter),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
