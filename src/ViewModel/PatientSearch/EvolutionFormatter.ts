import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { EncounterSearchResultCollection, PatientEvolution } from '@/Retrieval';
import { DateFormatter } from './DateFormatter';
import { SearchResultFormatter } from './SearchResultFormatter';
import { EvolutionEntryKind } from './Value/EvolutionEntryKind';
import { EvolutionEntryView } from './Value/EvolutionEntryView';
import { EvolutionView } from './Value/EvolutionView';

/**
 * EvolutionFormatter - the results in date order (G6) of docs/DESIGN.md § 2.8:
 * presence count, first and last mention, and every encounter with its
 * passages, its explicit absence or its pending preparation.
 */
export class EvolutionFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
        private readonly passageFormatter: SearchResultFormatter,
    ) {}

    public getEvolutionView(
        result: PatientEvolution,
        encountersById: ReadonlyMap<string, Encounter>,
        expandedEncounterIds: ReadonlySet<string>,
        query = '',
    ): EvolutionView {
        const Ll = this.localization.getLL();
        const isYearShown = this.dateFormatter.isYearShown(
            [...encountersById.values()].map((encounter) => encounter.getCreatedAt()),
        );
        const presentPresences = result.encounters.filter((presence) => presence.isPresent);
        const title =
            presentPresences.length === 1
                ? Ll.patientSearch.evolutionTitleOne({ total: result.totalEncounterCount })
                : Ll.patientSearch.evolutionTitleMany({
                      present: presentPresences.length,
                      total: result.totalEncounterCount,
                  });

        return new EvolutionView(
            title,
            this.getFirstLastMention(presentPresences, encountersById, isYearShown, Ll),
            this.getEvolutionEntries(
                result.encounters,
                encountersById,
                expandedEncounterIds,
                isYearShown,
                query,
                Ll,
            ),
        );
    }

    private appendAbsentEntries(
        entries: EvolutionEntryView[],
        absentPresences: readonly EncounterSearchResultCollection[],
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): void {
        if (absentPresences.length === 0) {
            return;
        }
        const firstPresence = absentPresences[0] as EncounterSearchResultCollection;
        if (absentPresences.length === 1) {
            entries.push(
                new EvolutionEntryView(
                    firstPresence.encounterId,
                    EvolutionEntryKind.AbsentSingle,
                    firstPresence.encounterId,
                    this.getEncounterDateLabel(firstPresence.encounterId, encountersById, isYearShown),
                    [],
                    null,
                    Ll.patientSearch.absentOne(),
                ),
            );

            return;
        }
        const lastPresence = absentPresences[absentPresences.length - 1] as EncounterSearchResultCollection;
        const firstDate = this.getEncounterDateLabel(firstPresence.encounterId, encountersById, isYearShown);
        const lastDate = this.getEncounterDateLabel(lastPresence.encounterId, encountersById, isYearShown);
        entries.push(
            new EvolutionEntryView(
                `absent-${firstPresence.encounterId}-${lastPresence.encounterId}`,
                EvolutionEntryKind.AbsentGroup,
                null,
                Ll.patientSearch.absentRange({ first: firstDate, last: lastDate }),
                [],
                null,
                Ll.patientSearch.absentMany({ count: absentPresences.length }),
            ),
        );
    }

    private getEncounterDateLabel(
        encounterId: string,
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
    ): string {
        const encounter = encountersById.get(encounterId);
        if (encounter === undefined) {
            return '';
        }

        return this.dateFormatter.getDateLabel(encounter.getCreatedAt(), isYearShown);
    }

    private getEvolutionEntries(
        presences: readonly EncounterSearchResultCollection[],
        encountersById: ReadonlyMap<string, Encounter>,
        expandedEncounterIds: ReadonlySet<string>,
        isYearShown: boolean,
        query: string,
        Ll: TranslationFunctions,
    ): EvolutionEntryView[] {
        const entries: EvolutionEntryView[] = [];
        const absentPresences: EncounterSearchResultCollection[] = [];
        for (const presence of presences) {
            if (presence.isIndexed && !presence.isPresent) {
                absentPresences.push(presence);
                continue;
            }
            this.appendAbsentEntries(entries, absentPresences, encountersById, isYearShown, Ll);
            absentPresences.length = 0;
            entries.push(
                presence.isIndexed
                    ? this.getPresentEntry(
                          presence,
                          encountersById,
                          expandedEncounterIds.has(presence.encounterId),
                          isYearShown,
                          query,
                          Ll,
                      )
                    : this.getNotReadyEntry(presence, encountersById, isYearShown, Ll),
            );
        }
        this.appendAbsentEntries(entries, absentPresences, encountersById, isYearShown, Ll);

        return entries;
    }

    private getFirstLastMention(
        presentPresences: readonly EncounterSearchResultCollection[],
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): string | null {
        const range = this.dateFormatter.getDateRange(
            presentPresences.map((presence) => presence.encounterId),
            encountersById,
            isYearShown,
        );
        if (range === null) {
            return null;
        }
        if (range.isSingleDay()) {
            return Ll.patientSearch.singleMention({ date: range.firstLabel });
        }

        return Ll.patientSearch.firstLastMention({ first: range.firstLabel, last: range.lastLabel });
    }

    private getNotReadyEntry(
        presence: EncounterSearchResultCollection,
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): EvolutionEntryView {
        return new EvolutionEntryView(
            presence.encounterId,
            EvolutionEntryKind.NotReady,
            presence.encounterId,
            this.getEncounterDateLabel(presence.encounterId, encountersById, isYearShown),
            [],
            null,
            Ll.patientSearch.notReady(),
        );
    }

    /** The closest passage with the count of the others, or every relevant passage once the row is opened. */
    private getPresentEntry(
        presence: EncounterSearchResultCollection,
        encountersById: ReadonlyMap<string, Encounter>,
        isExpanded: boolean,
        isYearShown: boolean,
        query: string,
        Ll: TranslationFunctions,
    ): EvolutionEntryView {
        const encounter = encountersById.get(presence.encounterId) ?? null;
        const displayedHits = isExpanded ? presence.results : presence.results.slice(0, 1);
        const passageCountLabel =
            !isExpanded && presence.results.length > 1
                ? Ll.patientSearch.seePassages({ count: presence.results.length })
                : null;

        return new EvolutionEntryView(
            presence.encounterId,
            EvolutionEntryKind.Present,
            presence.encounterId,
            this.getEncounterDateLabel(presence.encounterId, encountersById, isYearShown),
            displayedHits.map((hit) => this.passageFormatter.getSearchResultView(hit, encounter, isYearShown, query)),
            passageCountLabel,
        );
    }
}

Container.register(
    EvolutionFormatter,
    () =>
        new EvolutionFormatter(
            Container.get(Localization),
            Container.get(DateFormatter),
            Container.get(SearchResultFormatter),
        ),
);
