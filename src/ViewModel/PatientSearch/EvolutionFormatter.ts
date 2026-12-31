import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { EncounterThemePresence, EvolutionSearchResult, TranscriptSearchHit } from '@/Retrieval';
import { DateFormatter } from './DateFormatter';
import { PassageFormatter } from './PassageFormatter';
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
        private readonly passageFormatter: PassageFormatter,
    ) {}

    public getEvolutionView(
        result: EvolutionSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
        openedHitsByEncounterId: ReadonlyMap<string, readonly TranscriptSearchHit[]>,
    ): EvolutionView {
        const Ll = this.localization.getLL();
        const isYearShown = this.dateFormatter.isYearShown(
            [...encountersById.values()].map((encounter) => encounter.getCreatedAt()),
        );
        const presentPresences = result.encounters.filter((presence) => presence.isPresent);
        const title =
            presentPresences.length === 1
                ? Ll.subjectSearch.evolutionTitleOne({ total: result.totalEncounterCount })
                : Ll.subjectSearch.evolutionTitleMany({
                      present: presentPresences.length,
                      total: result.totalEncounterCount,
                  });

        return new EvolutionView(
            title,
            this.getFirstLastMention(presentPresences, encountersById, isYearShown, Ll),
            this.getEvolutionEntries(result.encounters, encountersById, openedHitsByEncounterId, isYearShown, Ll),
        );
    }

    private appendAbsentEntries(
        entries: EvolutionEntryView[],
        absentPresences: readonly EncounterThemePresence[],
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): void {
        if (absentPresences.length === 0) {
            return;
        }
        const firstPresence = absentPresences[0] as EncounterThemePresence;
        if (absentPresences.length === 1) {
            entries.push(
                new EvolutionEntryView(
                    firstPresence.encounterId,
                    EvolutionEntryKind.AbsentSingle,
                    firstPresence.encounterId,
                    this.getEncounterDateLabel(firstPresence.encounterId, encountersById, isYearShown),
                    [],
                    null,
                    Ll.subjectSearch.absentOne(),
                ),
            );

            return;
        }
        const lastPresence = absentPresences[absentPresences.length - 1] as EncounterThemePresence;
        const firstDate = this.getEncounterDateLabel(firstPresence.encounterId, encountersById, isYearShown);
        const lastDate = this.getEncounterDateLabel(lastPresence.encounterId, encountersById, isYearShown);
        entries.push(
            new EvolutionEntryView(
                `absent-${firstPresence.encounterId}-${lastPresence.encounterId}`,
                EvolutionEntryKind.AbsentGroup,
                null,
                Ll.subjectSearch.absentRange({ first: firstDate, last: lastDate }),
                [],
                null,
                Ll.subjectSearch.absentMany({ count: absentPresences.length }),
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
        presences: readonly EncounterThemePresence[],
        encountersById: ReadonlyMap<string, Encounter>,
        openedHitsByEncounterId: ReadonlyMap<string, readonly TranscriptSearchHit[]>,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): EvolutionEntryView[] {
        const entries: EvolutionEntryView[] = [];
        const absentPresences: EncounterThemePresence[] = [];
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
                          openedHitsByEncounterId.get(presence.encounterId) ?? null,
                          isYearShown,
                          Ll,
                      )
                    : this.getNotReadyEntry(presence, encountersById, isYearShown, Ll),
            );
        }
        this.appendAbsentEntries(entries, absentPresences, encountersById, isYearShown, Ll);

        return entries;
    }

    private getFirstLastMention(
        presentPresences: readonly EncounterThemePresence[],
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
            return Ll.subjectSearch.singleMention({ date: range.firstLabel });
        }

        return Ll.subjectSearch.firstLastMention({ first: range.firstLabel, last: range.lastLabel });
    }

    private getNotReadyEntry(
        presence: EncounterThemePresence,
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
            Ll.subjectSearch.notReady(),
        );
    }

    /** The closest passage with the count of the others, or every passage once the row is opened. */
    private getPresentEntry(
        presence: EncounterThemePresence,
        encountersById: ReadonlyMap<string, Encounter>,
        openedHits: readonly TranscriptSearchHit[] | null,
        isYearShown: boolean,
        Ll: TranslationFunctions,
    ): EvolutionEntryView {
        const encounter = encountersById.get(presence.encounterId) ?? null;
        const closestHits = presence.bestHit === null ? [] : [presence.bestHit];
        const passageCountLabel =
            openedHits === null && presence.nbPassagesAboveThreshold > 1
                ? Ll.subjectSearch.seePassages({ count: presence.nbPassagesAboveThreshold })
                : null;

        return new EvolutionEntryView(
            presence.encounterId,
            EvolutionEntryKind.Present,
            presence.encounterId,
            this.getEncounterDateLabel(presence.encounterId, encountersById, isYearShown),
            (openedHits ?? closestHits).map((hit) => this.passageFormatter.getPassageView(hit, encounter, isYearShown)),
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
            Container.get(PassageFormatter),
        ),
);
