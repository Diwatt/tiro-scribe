import { Container } from '@/Core/Container';
import { EncounterNoteRepository } from '@/Repository';

/**
 * DraftStore - the therapist's notes of each encounter, one free text per
 * encounter in the encrypted database. Every write goes to disk at once; the
 * text is never logged.
 */
export class DraftStore {
    public constructor(private readonly repository: EncounterNoteRepository) {}

    /** Adds one line at the end; the existing text is never rewritten. */
    public async appendLine(encounterUuid: string, line: string): Promise<void> {
        const text = (await this.getText(encounterUuid)).trimEnd();

        await this.setText(encounterUuid, text === '' ? line : `${text}\n${line}`);
    }

    public async getText(encounterUuid: string): Promise<string> {
        const note = await this.repository.findByEncounter(encounterUuid);

        return note?.getText() ?? '';
    }

    public async setText(encounterUuid: string, text: string): Promise<void> {
        await this.repository.saveText(encounterUuid, text);
    }
}

Container.register(DraftStore, () => new DraftStore(Container.get(EncounterNoteRepository)));
