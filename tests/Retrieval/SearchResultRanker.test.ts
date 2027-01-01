import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { TranscriptChunkMatch } from '@/Repository';
import { SearchResultRanker, SearchCandidateCollection } from '@/Retrieval';
import { ChunkVector } from '@/Service';

dayjs.extend(utc);

const QUERY_VECTOR = Float32Array.of(1);
const ranker = new SearchResultRanker();
const ENCOUNTERS = [encounterOf('encounter-1', 'patient-1')];

function encounterOf(uuid: string, patientId: string | null): Encounter {
    return new Encounter({
        uuid,
        therapistId: 'therapist-1',
        patientId,
        createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    });
}

function chunkOf(uuid: string, encounterId = 'encounter-1'): TranscriptChunk {
    return new TranscriptChunk({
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
}

function vectorOf(uuid: string, similarity: number, encounterId = 'encounter-1'): ChunkVector {
    return new ChunkVector(chunkOf(uuid, encounterId), Float32Array.of(similarity));
}

function matchOf(uuid: string, hasExactMatch: boolean, encounterId = 'encounter-1'): TranscriptChunkMatch {
    return new TranscriptChunkMatch(chunkOf(uuid, encounterId), hasExactMatch);
}

describe('SearchResultRanker', () => {
    it('fuses the dense and lexical rankings by RRF, a chunk found by both paths first', () => {
        const candidates = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-dense', 0.9), vectorOf('chunk-both', 0.6)],
            [matchOf('chunk-lexical', true), matchOf('chunk-both', false)],
        );

        const result = ranker.rank(candidates, ENCOUNTERS, 10);

        expect(result.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-both', 'chunk-dense', 'chunk-lexical']);
        expect(result.results[0]?.score.rrfScore).toBeGreaterThan(result.results[1]?.score.rrfScore ?? 0);
        expect(result.results[0]?.score.denseSimilarity).toBeCloseTo(0.6);
    });

    it('caps the hits at topK while counting the whole searched scope', () => {
        const candidates = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.9), vectorOf('chunk-2', 0.8), vectorOf('chunk-3', 0.7)],
            [],
        );

        const result = ranker.rank(candidates, ENCOUNTERS, 2);

        expect(result.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-1', 'chunk-2']);
        expect(result.totalPassageCount).toBe(3);
        expect(result.totalEncounterCount).toBe(1);
    });

    it('skips a candidate the relevance rule drops and keeps scanning to fill topK', () => {
        const candidates = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-a', 0.2)],
            [matchOf('chunk-z', true)],
        );

        const result = ranker.rank(candidates, ENCOUNTERS, 1);

        expect(result.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-z']);
    });

    it('stamps each hit with the patient of its encounter, null when the encounter is not loaded', () => {
        const candidates = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.9, 'encounter-1'), vectorOf('chunk-2', 0.8, 'encounter-unknown')],
            [],
        );

        const result = ranker.rank(candidates, ENCOUNTERS, 10);

        expect(result.results.map((hit) => hit.patientId)).toEqual(['patient-1', null]);
    });

    it('answers no hit and zero counts without any candidate', () => {
        const result = ranker.rank(new SearchCandidateCollection(QUERY_VECTOR, [], []), ENCOUNTERS, 10);

        expect(result.results).toEqual([]);
        expect(result.totalPassageCount).toBe(0);
        expect(result.totalEncounterCount).toBe(0);
    });
});
