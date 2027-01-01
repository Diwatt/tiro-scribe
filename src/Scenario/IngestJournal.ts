import { File, Paths } from 'expo-file-system';
import { z } from 'zod';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { FileEraser } from '@/Core/FileEraser';
import { ScenarioException } from './Exception/ScenarioException';
import { ErrorMessage } from '@/Exception';

/**
 * IngestJournal - the ingested session ids, persisted in the app's
 * documents (`scenario-ingested.json`). A relaunch reads it back and skips
 * what already entered the vault, so an interrupted pack resumes without
 * duplicating an encounter. An unreadable journal reads as empty.
 */
export class IngestJournal {
    public static readonly VERSION = 1;
    public static readonly FILE_NAME = 'scenario-ingested.json';
    private static readonly SCHEMA = z.object({
        version: z.literal(IngestJournal.VERSION),
        sessionIds: z.array(z.string()),
    });

    private sessionIds: Set<string> | null = null;

    public constructor(private readonly logger: AppLogger) {}

    public async getSessionIds(): Promise<ReadonlySet<string>> {
        if (this.sessionIds === null) {
            this.sessionIds = await this.load();
        }

        return this.sessionIds;
    }

    public async add(sessionId: string): Promise<void> {
        const sessionIds = new Set(await this.getSessionIds());
        if (sessionIds.has(sessionId)) {
            return;
        }
        sessionIds.add(sessionId);
        this.sessionIds = sessionIds;
        await this.save(sessionIds);
    }

    /** Forgets every ingested session: the next ingestion replays the whole pack. */
    public async clear(): Promise<void> {
        this.sessionIds = new Set();
        FileEraser.eraseIfPresent(IngestJournal.getFile());
    }

    private static getFile(): File {
        return new File(Paths.document, IngestJournal.FILE_NAME);
    }

    private async load(): Promise<Set<string>> {
        const file = IngestJournal.getFile();
        if (!file.exists) {
            return new Set();
        }
        try {
            const parsed = IngestJournal.SCHEMA.safeParse(JSON.parse(await file.text()));
            if (!parsed.success) {
                this.logger.warn('[IngestJournal] journal unreadable, starting empty', {
                    issue: parsed.error.message,
                });

                return new Set();
            }

            return new Set(parsed.data.sessionIds);
        } catch (error: unknown) {
            this.logger.warn('[IngestJournal] journal unreadable, starting empty', {
                message: ErrorMessage.describe(error),
            });

            return new Set();
        }
    }

    private async save(sessionIds: ReadonlySet<string>): Promise<void> {
        const file = IngestJournal.getFile();
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        try {
            await file.write(
                JSON.stringify({ version: IngestJournal.VERSION, sessionIds: [...sessionIds] }),
            );
        } catch (error: unknown) {
            throw new ScenarioException(
                'The scenario journal could not be written',
                'JOURNAL_WRITE_FAILED',
                error instanceof Error ? error : undefined,
            );
        }
    }
}

Container.register(
    IngestJournal,
    () => new IngestJournal(Container.get(AppLogger)),
);
