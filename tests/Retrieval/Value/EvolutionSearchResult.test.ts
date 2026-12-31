import { EncounterThemePresence, EvolutionSearchResult, TranscriptSearchHit } from '@/Retrieval';

const hitOf = (chunkId: string, encounterId: string): TranscriptSearchHit =>
    new TranscriptSearchHit(chunkId, encounterId, 'patient-1', 0, 1_000, 'words', 'patient', true, 0.2, 0.03);

const absent = new EncounterThemePresence('enc-1', true, 0.2, false, null, 0);
const present = new EncounterThemePresence('enc-2', true, 0.7, true, hitOf('dense', 'enc-2'), 3);

describe('EvolutionSearchResult.withHits', () => {
    it('makes an encounter present on its first ranked passage and counts them', () => {
        const result = new EvolutionSearchResult([absent, present], 2, 4).withHits([
            hitOf('chunk-a', 'enc-1'),
            hitOf('chunk-b', 'enc-1'),
        ]);

        expect(result.encounters[0]).toMatchObject({ isPresent: true, nbPassagesAboveThreshold: 2 });
        expect(result.encounters[0].bestHit?.chunkId).toBe('chunk-a');
        expect(result.indexedEncounterCount).toBe(2);
        expect(result.totalEncounterCount).toBe(4);
    });

    it('leaves an encounter without ranked passage as it was', () => {
        const result = new EvolutionSearchResult([absent, present], 2, 2).withHits([]);

        expect(result.encounters).toEqual([absent, present]);
    });

    it('never lowers the number of passages above the threshold', () => {
        const result = new EvolutionSearchResult([present], 1, 1).withHits([hitOf('chunk-a', 'enc-2')]);

        expect(result.encounters[0].nbPassagesAboveThreshold).toBe(3);
    });
});
