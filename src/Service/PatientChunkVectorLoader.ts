import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';
import { TranscriptChunkFilter } from '@/Repository/Value/TranscriptChunkFilter';
import { ChunkVector } from './Value/ChunkVector';

/**
 * PatientChunkVectorLoader - loads a patient's transcript chunks with their
 * decoded float32 vectors once per search session, dropped on any chunk write
 * or vault close.
 */
export class PatientChunkVectorLoader {
    private readonly vectorsByPatient = new Map<string, readonly ChunkVector[]>();

    public constructor(private readonly repository: TranscriptChunkRepository) {
        this.repository.onChunksChanged(() => this.clear());
        Database.onClosed(() => this.clear());
    }

    public clear(): void {
        this.vectorsByPatient.clear();
    }

    public async getVectorsOf(patientId: string): Promise<readonly ChunkVector[]> {
        const cached = this.vectorsByPatient.get(patientId);
        if (cached !== undefined) {
            return cached;
        }
        const chunks = await this.repository.findByPatient(patientId, new TranscriptChunkFilter());
        const vectors = chunks.map((chunk) => new ChunkVector(chunk, chunk.getEmbedding()));
        this.vectorsByPatient.set(patientId, vectors);

        return vectors;
    }
}

Container.register(
    PatientChunkVectorLoader,
    () => new PatientChunkVectorLoader(Container.get(TranscriptChunkRepository)),
);
