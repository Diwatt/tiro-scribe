import { Container } from '@/Core/Container';

/*
 * ==========================================================================
 * TODO(data) - THE NOTES ARE NOT SAVED (DESIGN.md 2.9, frame F6)
 * --------------------------------------------------------------------------
 * Missing: a note entity (one per encounter), its repository and migration
 * in the encrypted database, and its deletion with the encounter.
 * Until then the text lives in memory and is gone when the app closes: the
 * screen says so and the row is shown in development builds only.
 * To plug: replace the map below by the repository, make isPersisted()
 * answer true, then open the row to every build. Never log the text.
 * ==========================================================================
 */

/** DraftStore - the therapist's notes of each encounter, one free text per encounter. */
export class DraftStore {
    private readonly textByEncounterId = new Map<string, string>();

    /** Adds one line at the end; the existing text is never rewritten. */
    public appendLine(encounterUuid: string, line: string): void {
        const text = this.getText(encounterUuid).trimEnd();
        this.setText(encounterUuid, text === '' ? line : `${text}\n${line}`);
    }

    public getText(encounterUuid: string): string {
        return this.textByEncounterId.get(encounterUuid) ?? '';
    }

    public isPersisted(): boolean {
        return false;
    }

    public setText(encounterUuid: string, text: string): void {
        this.textByEncounterId.set(encounterUuid, text);
    }
}

Container.register(DraftStore, () => new DraftStore());
