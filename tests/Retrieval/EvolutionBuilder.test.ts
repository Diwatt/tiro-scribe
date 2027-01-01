import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { TranscriptChunkMatch } from '@/Repository';
import { EvolutionBuilder, SearchCandidateCollection } from '@/Retrieval';
import { ChunkVector } from '@/Service';

dayjs.extend(utc);

const QUERY_VECTOR = Float32Array.of(1);
const builder = new EvolutionBuilder();

const encounterOf = (uuid: string, patientId: string | null, createdAt: string): Encounter =>
    new Encounter({
        uuid,
        therapistId: 'therapist-1',
        patientId,
        createdAt: dayjs.utc(createdAt),
    });

const chunkOf = (uuid: string, encounterId: string): TranscriptChunk =>
    new TranscriptChunk({
        uuid,
        encounterId,
        speakerLabel: 'patient',
        text: `texte ${uuid}`,
        startMs: 0,
        endMs: 1_000,
        speechTurnStartIndex: 0,
        speechTurnEndIndex: 0,
        embedding: Float32VectorCodec.encode(Float32Array.of(0)),
        dimension: 1,
        modelName: 'paraphrase-multilingual-minilm-l12-v2',
        modelVersion: '8da4w',
    });

const vectorOf = (uuid: string, similarity: number, encounterId: string): ChunkVector =>
    new ChunkVector(chunkOf(uuid, encounterId), Float32Array.of(similarity));

const matchOf = (uuid: string, encounterId: string): TranscriptChunkMatch =>
    new TranscriptChunkMatch(chunkOf(uuid, encounterId), true);

describe('EvolutionBuilder', () => {
    it('lists every encounter chronologically with its indexed flag and its relevant passages', () => {
        const early = encounterOf('encounter-early', 'patient-1', '2026-01-01T10:00:00Z');
        const late = encounterOf('encounter-late', 'patient-2', '2026-02-01T10:00:00Z');
        const candidates = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-late', 0.9, 'encounter-late')],
            [matchOf('chunk-early', 'encounter-early')],
        );

        const result = builder.build([late, early], new Set(['encounter-late']), candidates);

        expect(result.encounters.map((presence) => presence.encounterId)).toEqual([
            'encounter-early',
            'encounter-late',
        ]);
        expect(result.encounters[0]?.isIndexed).toBe(false);
        expect(result.encounters[0]?.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-early']);
        expect(result.encounters[0]?.results[0]?.patientId).toBe('patient-1');
        expect(result.encounters[1]?.isIndexed).toBe(true);
        expect(result.encounters[1]?.results[0]?.patientId).toBe('patient-2');
        expect(result.indexedEncounterCount).toBe(1);
        expect(result.totalEncounterCount).toBe(2);
    });

    it('keeps an encounter without any relevant passage as an absent presence', () => {
        const encounter = encounterOf('encounter-1', 'patient-1', '2026-01-01T10:00:00Z');

        const result = builder.build([encounter], new Set(['encounter-1']), new SearchCandidateCollection(QUERY_VECTOR, [], []));

        expect(result.encounters[0]?.isPresent).toBe(false);
        expect(result.encounters[0]?.isIndexed).toBe(true);
    });

    it('answers no presence without any encounter', () => {
        const result = builder.build([], new Set(), new SearchCandidateCollection(QUERY_VECTOR, [], []));

        expect(result.encounters).toEqual([]);
        expect(result.indexedEncounterCount).toBe(0);
        expect(result.totalEncounterCount).toBe(0);
    });
});
