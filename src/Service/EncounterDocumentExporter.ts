import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { FileEraser } from '@/Core/FileEraser';
import type { Encounter, EncounterSummary, Transcription } from '@/Entity';
import { SharingUnavailableException } from '@/Exception';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterScreenFormatter } from '@/ViewData';
import { EncounterDocumentSection } from './Value/EncounterDocumentSection';
import { EncounterExportFormat, type EncounterExportOptions } from './Value/EncounterExportOptions';

/**
 * EncounterDocumentExporter - writes one encounter as plain text or PDF and
 * opens the system share sheet. The temporary file carries the date only, is
 * erased as soon as the share returns, and leftovers from a killed run are
 * swept at the next boot.
 */
export class EncounterDocumentExporter {
    public static readonly FILE_PREFIX = 'seance';
    public static readonly FILE_DATE_FORMAT = 'YYYY-MM-DD';

    public constructor(
        private readonly localization: Localization,
        private readonly screenFormatter: EncounterScreenFormatter,
        private readonly logger: AppLogger,
    ) {}

    public getDocumentHtmlOf(
        encounter: Encounter,
        transcription: Transcription | null,
        summary: EncounterSummary | null,
        options: EncounterExportOptions,
    ): string {
        const body = this.getSectionsOf(encounter, transcription, summary, options)
            .map(
                (section) =>
                    `<section><h1>${this.escapeHtml(section.title)}</h1><div class="body">${this.escapeHtml(section.body)}</div></section>`,
            )
            .join('');

        return `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#2B2E32;font-size:13pt;line-height:1.5;margin:32px}h1{font-size:15pt;margin:0 0 10px}.body{white-space:pre-wrap;margin-bottom:26px}</style></head><body>${body}</body></html>`;
    }

    public getDocumentTextOf(
        encounter: Encounter,
        transcription: Transcription | null,
        summary: EncounterSummary | null,
        options: EncounterExportOptions,
    ): string {
        const sections = this.getSectionsOf(encounter, transcription, summary, options);
        if (sections.length === 0) {
            return '';
        }

        return `${sections.map((section) => `${section.title}\n\n${section.body}`).join('\n\n\n')}\n`;
    }

    public getFileNameOf(encounter: Encounter, options: EncounterExportOptions): string {
        const date = encounter.getCreatedAt().local().format(EncounterDocumentExporter.FILE_DATE_FORMAT);

        return `${EncounterDocumentExporter.FILE_PREFIX}-${date}.${options.getFileExtension()}`;
    }

    public async share(
        encounter: Encounter,
        transcription: Transcription | null,
        summary: EncounterSummary | null,
        options: EncounterExportOptions,
    ): Promise<void> {
        const isSharingAvailable = await Sharing.isAvailableAsync();
        if (!isSharingAvailable) {
            throw new SharingUnavailableException();
        }
        const file = await this.writeFile(encounter, transcription, summary, options);
        try {
            await Sharing.shareAsync(file.uri, this.getSharingOptionsOf(options.format));
        } finally {
            FileEraser.eraseIfPresent(file);
        }
    }

    /** Erases every export file a previous run left in the cache. */
    public sweepCache(): void {
        try {
            for (const entry of Paths.cache.list()) {
                if (entry instanceof File && this.isExportFileName(entry.name)) {
                    FileEraser.eraseIfPresent(entry);
                }
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.warn('[EncounterDocumentExporter] cache sweep failed', { message });
        }
    }

    private escapeHtml(value: string): string {
        return value
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    private getMetadataBodyOf(encounter: Encounter, transcription: Transcription | null): string {
        const translation = this.translationFunctions();
        const lines = [
            translation.exportDocument.date({
                value: encounter.getCreatedAt().local().format(translation.exportDocument.dateFormat()),
            }),
            translation.exportDocument.duration({
                value: this.screenFormatter.getDurationOf(encounter.getTotalDuration()),
            }),
        ];
        const model = this.getModelLabelOf(transcription);
        if (model !== null) {
            lines.push(translation.exportDocument.model({ value: model }));
        }

        return lines.join('\n');
    }

    private getModelLabelOf(transcription: Transcription | null): string | null {
        if (transcription === null) {
            return null;
        }
        const name = transcription.getModelName().trim();
        if (name.length === 0) {
            return null;
        }
        const version = transcription.getModelVersion().trim();

        return version.length === 0 ? name : `${name} ${version}`;
    }

    private getSectionsOf(
        encounter: Encounter,
        transcription: Transcription | null,
        summary: EncounterSummary | null,
        options: EncounterExportOptions,
    ): EncounterDocumentSection[] {
        const translation = this.translationFunctions();
        const sections: EncounterDocumentSection[] = [];
        if (options.hasTranscript) {
            const body = this.getTranscriptBodyOf(transcription);
            if (body !== null) {
                sections.push(new EncounterDocumentSection(translation.exportDocument.transcript(), body));
            }
        }
        if (options.hasSummary) {
            const body = this.getSummaryBodyOf(summary);
            if (body !== null) {
                sections.push(new EncounterDocumentSection(translation.exportDocument.summary(), body));
            }
        }
        if (options.hasMetadata) {
            sections.push(
                new EncounterDocumentSection(
                    translation.exportDocument.metadata(),
                    this.getMetadataBodyOf(encounter, transcription),
                ),
            );
        }

        return sections;
    }

    private getSharingOptionsOf(format: EncounterExportFormat): Sharing.SharingOptions {
        if (format === EncounterExportFormat.Pdf) {
            return {
                // biome-ignore lint/style/useNamingConvention: <third party>
                UTI: '.pdf',
                mimeType: 'application/pdf',
            };
        }

        return {
            // biome-ignore lint/style/useNamingConvention: <third party>
            UTI: 'public.plain-text',
            mimeType: 'text/plain',
        };
    }

    private getSummaryBodyOf(summary: EncounterSummary | null): string | null {
        if (summary === null || !summary.isComplete) {
            return null;
        }
        const text = summary.getText().trim();

        return text.length === 0 ? null : text;
    }

    private getTranscriptBodyOf(transcription: Transcription | null): string | null {
        if (transcription === null) {
            return null;
        }
        const lines = this.screenFormatter.getLinesOf(transcription.getSpeechTurns());
        if (lines.length === 0) {
            return null;
        }

        return lines.map((line) => `${line.time} · ${line.speakerLabel}\n${line.text}`).join('\n\n');
    }

    private isExportFileName(name: string): boolean {
        const hasPrefix = name.startsWith(`${EncounterDocumentExporter.FILE_PREFIX}-`);

        return hasPrefix && (name.endsWith('.txt') || name.endsWith('.pdf'));
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }

    private async writeFile(
        encounter: Encounter,
        transcription: Transcription | null,
        summary: EncounterSummary | null,
        options: EncounterExportOptions,
    ): Promise<File> {
        const fileName = this.getFileNameOf(encounter, options);
        if (options.format === EncounterExportFormat.Text) {
            const file = new File(Paths.cache, fileName);
            file.create({ overwrite: true });
            await file.write(this.getDocumentTextOf(encounter, transcription, summary, options));

            return file;
        }
        const printed = await Print.printToFileAsync({
            html: this.getDocumentHtmlOf(encounter, transcription, summary, options),
        });
        const printedFile = new File(printed.uri);
        const target = new File(Paths.cache, fileName);
        FileEraser.eraseIfPresent(target);
        await printedFile.move(target);

        return printedFile;
    }
}

Container.register(
    EncounterDocumentExporter,
    () =>
        new EncounterDocumentExporter(
            Container.get(Localization),
            Container.get(EncounterScreenFormatter),
            Container.get(AppLogger),
        ),
);
