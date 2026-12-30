jest.mock('expo-file-system', () => {
    const files = new Map<string, { uri: string; name: string; content?: string }>();

    class MockFile {
        public uri: string;

        public constructor(...parts: Array<string | { uri?: string; name?: string }>) {
            const first = parts[0];
            const base = typeof first === 'string' ? first : (first?.uri ?? 'file:///cache');
            const names = parts
                .slice(1)
                .map((part) => (typeof part === 'string' ? part : (part?.name ?? '')))
                .filter((name) => name.length > 0);
            const joined = names.length === 0 ? base : `${base.replace(/\/$/, '')}/${names.join('/')}`;
            this.uri = joined.startsWith('file://') ? joined : `file:///cache/${joined}`;
        }

        public get exists(): boolean {
            return files.has(this.uri);
        }

        public get name(): string {
            return this.uri.split('/').pop() ?? '';
        }

        public create(): void {
            files.set(this.uri, { uri: this.uri, name: this.name });
        }

        public async write(content: string): Promise<void> {
            const entry = files.get(this.uri) ?? { uri: this.uri, name: this.name };

            files.set(this.uri, { ...entry, content });
        }

        public delete(): void {
            if (!files.has(this.uri)) {
                throw new Error('missing file');
            }
            files.delete(this.uri);
        }

        public async move(destination: MockFile): Promise<void> {
            const entry = files.get(this.uri);
            if (entry === undefined) {
                throw new Error('missing source');
            }
            files.delete(this.uri);
            files.set(destination.uri, {
                uri: destination.uri,
                name: destination.name,
                content: entry.content,
            });
            this.uri = destination.uri;
        }
    }

    const cache = {
        uri: 'file:///cache',
        name: 'cache',
        list: () => Array.from(files.values()).map((entry) => new MockFile(entry.uri)),
    };

    return { File: MockFile, Paths: { cache }, __mockFiles: files };
});
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, EncounterSummary, SpeechTurn, Transcription } from '@/Entity';
import { SharingUnavailableException } from '@/Exception';
import { Localization } from '@/Localization';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { EncounterTranscriptFormatter } from '@/ViewModel/Encounter/Sheet/EncounterTranscriptFormatter';
import { TurnTimingResolver } from '@/ViewModel/Encounter/Sheet/TurnTimingResolver';
import { EncounterDocumentExporter } from '@/ViewModel/Encounter/Export/EncounterDocumentExporter';
import { EncounterExportFormat, EncounterExportOptions } from '@/ViewModel/Encounter/Export/Value/EncounterExportOptions';

dayjs.extend(utc);

type MockEntry = { uri: string; name: string; content?: string };
const mockFiles = (FileSystem as unknown as { __mockFiles: Map<string, MockEntry> }).__mockFiles;

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const transcriptFormatter = new EncounterTranscriptFormatter(localization, new TurnTimingResolver());
const ll = localization.getTranslationFunctions(localization.getLocale());
const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
const exporter = new EncounterDocumentExporter(localization, headingFormatter, transcriptFormatter, logger);

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';
const ENCOUNTER = new Encounter({ therapistId: 'therapist-1',
    uuid: ENCOUNTER_UUID,
    createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
    totalDuration: 3_120_000,
});
const makeTranscription = (modelName = 'parakeet-ultra-int8', modelVersion = '8da8w'): Transcription =>
    new Transcription({
        encounterId: ENCOUNTER_UUID,
        modelName,
        modelVersion,
        speechTurns: [
            new SpeechTurn('turn-1', 134_000, 135_500, 'How has the week been?', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9),
            new SpeechTurn('turn-2', 140_000, 142_000, 'Rather better.', 'patient', 0.9),
        ],
    });
const TRANSCRIPTION = makeTranscription();
const SUMMARY = new EncounterSummary({
    encounterId: ENCOUNTER_UUID,
    text: 'The patient feels better.\n\nSecond paragraph.',
    isComplete: true,
});
const INCOMPLETE_SUMMARY = new EncounterSummary({
    encounterId: ENCOUNTER_UUID,
    text: 'Partial summary.',
    isComplete: false,
});
const expectedDate = (): string =>
    ENCOUNTER.getCreatedAt().local().format(ll.exportDocument.dateFormat());

describe('EncounterExportOptions', () => {
    it('has a selection when at least one section is checked', () => {
        expect(new EncounterExportOptions(EncounterExportFormat.Text, false, false, false).hasSelection()).toBe(false);
        expect(new EncounterExportOptions(EncounterExportFormat.Text, true, false, false).hasSelection()).toBe(true);
        expect(new EncounterExportOptions(EncounterExportFormat.Text, false, true, false).hasSelection()).toBe(true);
        expect(new EncounterExportOptions(EncounterExportFormat.Text, false, false, true).hasSelection()).toBe(true);
    });

    it('maps the format to its file extension', () => {
        expect(new EncounterExportOptions(EncounterExportFormat.Text, true, false, false).getFileExtension()).toBe('txt');
        expect(new EncounterExportOptions(EncounterExportFormat.Pdf, true, false, false).getFileExtension()).toBe('pdf');
    });
});

describe('EncounterDocumentExporter.getDocumentText', () => {
    it('renders the transcript, summary and metadata in order', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, true, true, true);

        const text = exporter.getDocumentText(ENCOUNTER, TRANSCRIPTION, SUMMARY, options);

        expect(text).toContain(ll.exportDocument.transcript());
        expect(text).toContain(`02:14 · ${ll.encounter.you()}\nHow has the week been?`);
        expect(text).toContain(`02:20 · ${ll.encounter.patient()}\nRather better.`);
        expect(text).toContain(ll.exportDocument.summary());
        expect(text).toContain('The patient feels better.');
        expect(text).toContain(ll.exportDocument.metadata());
        expect(text).toContain(ll.exportDocument.date({ value: expectedDate() }));
        expect(text).toContain(ll.exportDocument.duration({ value: headingFormatter.getDuration(3_120_000) }));
        expect(text).toContain(ll.exportDocument.model({ value: 'parakeet-ultra-int8 8da8w' }));
        expect(text.indexOf(ll.exportDocument.transcript())).toBeLessThan(text.indexOf(ll.exportDocument.summary()));
        expect(text.indexOf(ll.exportDocument.summary())).toBeLessThan(text.indexOf(ll.exportDocument.metadata()));
    });

    it('keeps only the checked sections', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, false, false, true);

        const text = exporter.getDocumentText(ENCOUNTER, TRANSCRIPTION, SUMMARY, options);

        expect(text).not.toContain(ll.exportDocument.transcript());
        expect(text).not.toContain(ll.exportDocument.summary());
        expect(text).toContain(ll.exportDocument.metadata());
    });

    it('returns an empty document when nothing is checked', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, false, false, false);

        expect(exporter.getDocumentText(ENCOUNTER, TRANSCRIPTION, SUMMARY, options)).toBe('');
    });

    it('omits an incomplete summary and a transcript with no turn', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, true, true, false);

        const text = exporter.getDocumentText(
            ENCOUNTER,
            new Transcription({ encounterId: ENCOUNTER_UUID, speechTurns: [] }),
            INCOMPLETE_SUMMARY,
            options,
        );

        expect(text).toBe('');
    });

    it('omits the model line when the transcription carries no model name', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, false, false, true);

        const text = exporter.getDocumentText(ENCOUNTER, makeTranscription('', ''), null, options);

        expect(text).toContain(ll.exportDocument.date({ value: expectedDate() }));
        expect(text).not.toContain(ll.exportDocument.model({ value: '' }));
    });

    it('writes the model name alone when the version is empty', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, false, false, true);

        const text = exporter.getDocumentText(ENCOUNTER, makeTranscription('gemma-4-e2b', ''), null, options);

        expect(text).toContain(ll.exportDocument.model({ value: 'gemma-4-e2b' }));
    });

    it('omits the model line when there is no transcription', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Text, false, false, true);

        const text = exporter.getDocumentText(ENCOUNTER, null, null, options);

        expect(text).not.toContain(ll.exportDocument.model({ value: 'parakeet-ultra-int8 8da8w' }));
    });
});

describe('EncounterDocumentExporter.getDocumentHtml', () => {
    it('escapes the transcript text and keeps the checked sections', () => {
        const options = new EncounterExportOptions(EncounterExportFormat.Pdf, true, false, false);
        const transcription = new Transcription({
            encounterId: ENCOUNTER_UUID,
            speechTurns: [new SpeechTurn('t', 0, 1_000, 'a < b & c "d"', 'patient', 0.9)],
        });

        const html = exporter.getDocumentHtml(ENCOUNTER, transcription, SUMMARY, options);

        expect(html).toContain('a &lt; b &amp; c &quot;d&quot;');
        expect(html).toContain(ll.exportDocument.transcript());
        expect(html).not.toContain(ll.exportDocument.summary());
        expect(html).not.toContain(ll.exportDocument.metadata());
    });
});

describe('EncounterDocumentExporter.getFileName', () => {
    it('names the file after the encounter date and the format extension', () => {
        const date = ENCOUNTER.getCreatedAt().local().format('YYYY-MM-DD');

        expect(exporter.getFileName(ENCOUNTER, new EncounterExportOptions(EncounterExportFormat.Text, true, false, false))).toBe(
            `seance-${date}.txt`,
        );
        expect(exporter.getFileName(ENCOUNTER, new EncounterExportOptions(EncounterExportFormat.Pdf, true, false, false))).toBe(
            `seance-${date}.pdf`,
        );
    });
});

describe('EncounterDocumentExporter.share', () => {
    const textOptions = new EncounterExportOptions(EncounterExportFormat.Text, true, false, true);
    const pdfOptions = new EncounterExportOptions(EncounterExportFormat.Pdf, true, false, false);

    beforeEach(() => {
        mockFiles.clear();
        (Sharing.isAvailableAsync as jest.Mock).mockReset().mockResolvedValue(true);
        (Sharing.shareAsync as jest.Mock).mockReset().mockResolvedValue(undefined);
        (Print.printToFileAsync as jest.Mock).mockReset();
    });

    it('refuses when sharing is unavailable, leaving no file behind', async () => {
        (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(false);

        await expect(exporter.share(ENCOUNTER, TRANSCRIPTION, SUMMARY, textOptions)).rejects.toBeInstanceOf(
            SharingUnavailableException,
        );

        expect(mockFiles.size).toBe(0);
        expect(Print.printToFileAsync).not.toHaveBeenCalled();
    });

    it('writes the text file, shares it and erases it afterwards', async () => {
        let sharedUri = '';
        let sharedContent: string | undefined;
        (Sharing.shareAsync as jest.Mock).mockImplementation(async (uri: string) => {
            sharedUri = uri;
            sharedContent = mockFiles.get(uri)?.content;
        });

        await exporter.share(ENCOUNTER, TRANSCRIPTION, SUMMARY, textOptions);

        expect(sharedUri).toBe(`file:///cache/${exporter.getFileName(ENCOUNTER, textOptions)}`);
        expect(sharedContent).toContain('How has the week been?');
        expect(Sharing.shareAsync).toHaveBeenCalledWith(sharedUri, {
            UTI: 'public.plain-text',
            mimeType: 'text/plain',
        });
        expect(mockFiles.size).toBe(0);
    });

    it('prints the PDF, moves it to the date file name, shares it and erases it', async () => {
        const printedUri = 'file:///cache/print-temporary.pdf';
        (Print.printToFileAsync as jest.Mock).mockImplementation(async () => {
            mockFiles.set(printedUri, { uri: printedUri, name: 'print-temporary.pdf', content: 'pdf' });

            return { uri: printedUri };
        });

        await exporter.share(ENCOUNTER, TRANSCRIPTION, null, pdfOptions);

        expect(Print.printToFileAsync).toHaveBeenCalledWith({
            html: expect.stringContaining(ll.exportDocument.transcript()),
        });
        expect(Sharing.shareAsync).toHaveBeenCalledWith(
            `file:///cache/${exporter.getFileName(ENCOUNTER, pdfOptions)}`,
            { UTI: '.pdf', mimeType: 'application/pdf' },
        );
        expect(mockFiles.size).toBe(0);
    });

    it('erases the file when the share sheet rejects', async () => {
        (Sharing.shareAsync as jest.Mock).mockRejectedValue(new Error('share failed'));

        await expect(exporter.share(ENCOUNTER, TRANSCRIPTION, SUMMARY, textOptions)).rejects.toThrow('share failed');

        expect(mockFiles.size).toBe(0);
    });
});

describe('EncounterDocumentExporter.sweepCache', () => {
    beforeEach(() => {
        mockFiles.clear();
        (logger.warn as jest.Mock).mockReset();
    });

    it('erases the leftover export files and keeps the other cache files', () => {
        const textExport = new FileSystem.File('file:///cache/seance-2026-11-04.txt');
        textExport.create();
        const pdfExport = new FileSystem.File('file:///cache/seance-2026-11-05.pdf');
        pdfExport.create();
        const other = new FileSystem.File('file:///cache/other.txt');
        other.create();

        exporter.sweepCache();

        expect(textExport.exists).toBe(false);
        expect(pdfExport.exists).toBe(false);
        expect(other.exists).toBe(true);
    });

    it('logs and keeps running when the cache cannot be listed', () => {
        const spy = jest.spyOn(FileSystem.Paths.cache, 'list').mockImplementation(() => {
            throw new Error('no access');
        });

        expect(() => exporter.sweepCache()).not.toThrow();
        expect(logger.warn).toHaveBeenCalledWith('[EncounterDocumentExporter] cache sweep failed', {
            message: 'no access',
        });
        spy.mockRestore();
    });
});
