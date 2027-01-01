import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterSearchResultCollection } from './Value/EncounterSearchResultCollection';
import { PatientEvolution } from './Value/PatientEvolution';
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
    ): PatientEvolution {
        const chronological = EvolutionBuilder.sortChronologically(encounters);
        const presences = chronological.map((encounter) =>
            this.getPresence(encounter, indexedEncounterIds.has(encounter.getUuid()), candidates),
        );
        const nbIndexedEncounters = presences.filter((presence) => presence.isIndexed).length;

        return new PatientEvolution(presences, nbIndexedEncounters, presences.length);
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
    ): EncounterSearchResultCollection {
        const hits = candidates
            .getRelevantIn(encounter.getUuid())
            .map((candidate) => candidate.toSearchResult(encounter.getPatientId(), null));

        return new EncounterSearchResultCollection(encounter.getUuid(), isIndexed, hits);
    }
}

Container.register(EvolutionBuilder, () => new EvolutionBuilder());
