import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { EncounterThemePresence, EvolutionSearchResult } from '@/Retrieval';
import { SubjectDateFormatter } from './SubjectDateFormatter';
import { SubjectPassageFormatter } from './SubjectPassageFormatter';
import { SubjectEvolutionEntryKind } from './Value/SubjectEvolutionEntryKind';
import { SubjectEvolutionEntryReading } from './Value/SubjectEvolutionEntryReading';
import { SubjectEvolutionView } from './Value/SubjectEvolutionView';

/**
 * SubjectEvolutionFormatter - the chronological evolution (G6) of docs/DESIGN.md
 * § 2.8: presence count, first and last mention, and every encounter row with
 * its closest passage or its explicit absence.
 */
export class SubjectEvolutionFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: SubjectDateFormatter,
        private readonly passageFormatter: SubjectPassageFormatter,
    ) {}

    public getEvolutionView(
        question: string,
        result: EvolutionSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): SubjectEvolutionView {
        const Ll = this.translationFunctions();
        const presentPresences = result.encounters.filter((presence) => presence.isPresent);
        const title =
            presentPresences.length === 1
                ? Ll.subjectSearch.evolutionTitleOne({ query: question, total: result.totalEncounterCount })
                : Ll.subjectSearch.evolutionTitleMany({
                      query: question,
                      present: presentPresences.length,
                      total: result.totalEncounterCount,
                  });

        return new SubjectEvolutionView(
            title,
            this.getFirstLastMention(presentPresences, encountersById, Ll),
            Ll.subjectSearch.evolutionSection(),
            this.getEvolutionEntries(result.encounters, encountersById, Ll),
            Ll.subjectSearch.evolutionPrivacyNote(),
        );
    }

    private appendAbsentEntries(
        entries: SubjectEvolutionEntryReading[],
        absentPresences: readonly EncounterThemePresence[],
        encountersById: ReadonlyMap<string, Encounter>,
        Ll: TranslationFunctions,
    ): void {
        if (absentPresences.length === 0) {
            return;
        }
        const firstPresence = absentPresences[0] as EncounterThemePresence;
        if (absentPresences.length === 1) {
            entries.push(
                new SubjectEvolutionEntryReading(
                    firstPresence.encounterId,
                    SubjectEvolutionEntryKind.AbsentSingle,
                    firstPresence.encounterId,
                    this.getEncounterDateLabel(firstPresence.encounterId, encountersById),
                    null,
                    null,
                    Ll.subjectSearch.absentTheme(),
                ),
            );

            return;
        }
        const lastPresence = absentPresences[absentPresences.length - 1] as EncounterThemePresence;
        const firstDate = this.getEncounterDateLabel(firstPresence.encounterId, encountersById);
        const lastDate = this.getEncounterDateLabel(lastPresence.encounterId, encountersById);
        entries.push(
            new SubjectEvolutionEntryReading(
                `absent-${firstPresence.encounterId}-${lastPresence.encounterId}`,
                SubjectEvolutionEntryKind.AbsentGroup,
                null,
                Ll.subjectSearch.absentRange({ first: firstDate, last: lastDate }),
                null,
                null,
                Ll.subjectSearch.absentCount({ count: absentPresences.length }),
            ),
        );
    }

    private getEncounterDateLabel(encounterId: string, encountersById: ReadonlyMap<string, Encounter>): string {
        const encounter = encountersById.get(encounterId);
        if (encounter === undefined) {
            return '';
        }

        return this.dateFormatter.getDateLabel(encounter.getCreatedAt());
    }

    private getEvolutionEntries(
        presences: readonly EncounterThemePresence[],
        encountersById: ReadonlyMap<string, Encounter>,
        Ll: TranslationFunctions,
    ): SubjectEvolutionEntryReading[] {
        const entries: SubjectEvolutionEntryReading[] = [];
        const absentPresences: EncounterThemePresence[] = [];
        for (const presence of presences) {
            if (!presence.isPresent) {
                absentPresences.push(presence);
                continue;
            }
            this.appendAbsentEntries(entries, absentPresences, encountersById, Ll);
            absentPresences.length = 0;
            entries.push(this.getPresentEntry(presence, encountersById, Ll));
        }
        this.appendAbsentEntries(entries, absentPresences, encountersById, Ll);

        return entries;
    }

    private getFirstLastMention(
        presentPresences: readonly EncounterThemePresence[],
        encountersById: ReadonlyMap<string, Encounter>,
        Ll: TranslationFunctions,
    ): string | null {
        const range = this.dateFormatter.getDateRange(
            presentPresences.map((presence) => presence.encounterId),
            encountersById,
        );
        if (range === null) {
            return null;
        }
        if (range.isSingleDay()) {
            return Ll.subjectSearch.singleMention({ date: range.firstLabel });
        }

        return Ll.subjectSearch.firstLastMention({ first: range.firstLabel, last: range.lastLabel });
    }

    private getPresentEntry(
        presence: EncounterThemePresence,
        encountersById: ReadonlyMap<string, Encounter>,
        Ll: TranslationFunctions,
    ): SubjectEvolutionEntryReading {
        const encounter = encountersById.get(presence.encounterId) ?? null;
        const passage =
            presence.bestHit === null ? null : this.passageFormatter.getPassageReading(presence.bestHit, encounter);
        const passageCountLabel =
            presence.nbPassagesAboveThreshold > 1
                ? Ll.subjectSearch.seePassages({ count: presence.nbPassagesAboveThreshold })
                : null;

        return new SubjectEvolutionEntryReading(
            presence.encounterId,
            SubjectEvolutionEntryKind.Present,
            presence.encounterId,
            this.getEncounterDateLabel(presence.encounterId, encountersById),
            passage,
            passageCountLabel,
            null,
        );
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    SubjectEvolutionFormatter,
    () =>
        new SubjectEvolutionFormatter(
            Container.get(Localization),
            Container.get(SubjectDateFormatter),
            Container.get(SubjectPassageFormatter),
        ),
);
