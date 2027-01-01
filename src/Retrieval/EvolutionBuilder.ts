import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterPassageCollection } from './Value/EncounterPassageCollection';
import { EvolutionSearchResult } from './Value/EvolutionSearchResult';
import type { SearchCandidateCollection } from './Value/SearchCandidateCollection';

/**
 * EvolutionBuilder - the Over time tab of a patient search: every encounter of
 * the patient, chronologically, with its indexed flag and the relevant passages
 * the candidate collection keeps for it.
 */
export class EvolutionBuilder {
    public build(
        encounters: readonly Encounter[],
        indexedEncounterIds: ReadonlySet<string>,
        candidates: SearchCandidateCollection,
    ): EvolutionSearchResult {
        const chronological = EvolutionBuilder.sortChronologically(encounters);
        const presences = chronological.map((encounter) =>
            this.getPresence(encounter, indexedEncounterIds.has(encounter.getUuid()), candidates),
        );
        const nbIndexedEncounters = presences.filter((presence) => presence.isIndexed).length;

        return new EvolutionSearchResult(presences, nbIndexedEncounters, presences.length);
    }

    private static sortChronologically(encounters: readonly Encounter[]): Encounter[] {
        return [...encounters].sort(
            (first, second) => first.getCreatedAt().valueOf() - second.getCreatedAt().valueOf(),
        );
    }

    private getPresence(
        encounter: Encounter,
        isIndexed: boolean,
        candidates: SearchCandidateCollection,
    ): EncounterPassageCollection {
        const hits = candidates
            .getRelevantIn(encounter.getUuid())
            .map((candidate) => candidate.toPassage(encounter.getPatientId(), null));

        return new EncounterPassageCollection(encounter.getUuid(), isIndexed, hits);
    }
}

Container.register(EvolutionBuilder, () => new EvolutionBuilder());
