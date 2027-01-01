import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { ErrorMessage } from '@/Exception';
import { type EmbeddingConfig, EmbeddingModel, ModelConfigResolver } from '@/InferenceModel';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { EmbeddingIndexStep, ModelCache, StepDemand, SystemDeviceStateReader, TranscriptChunker } from '@/Pipeline';
import type { TranscriptChunkDraft } from '@/Pipeline/Chunking/Value/TranscriptChunkDraft';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';
import { EmbeddingModelAccess } from './Value/EmbeddingModelAccess';
import { EncounterTranscriptAccess } from './Value/EncounterTranscriptAccess';
import { PatientIndexPreparation } from './Value/PatientIndexPreparation';

/**
 * EmbeddingIndexPreparer - the on-demand subject search preparation outside
 * the pipeline: downloads and loads the embedding model, then indexes the
 * subject's encounters whose current chunks are missing. Best-effort: a
 * missing model reports unavailable instead of crashing the screen.
 */
export class EmbeddingIndexPreparer {
    public static readonly RESERVATION_OWNER = 'patient-search';
    public static readonly ESTIMATED_RAM_BYTES = EmbeddingIndexStep.ESTIMATED_RAM_BYTES;

    public constructor(
        private readonly modelAccess: EmbeddingModelAccess,
        private readonly transcriptAccess: EncounterTranscriptAccess,
        private readonly logger: AppLogger,
    ) {}

    public async prepare(patientId: string): Promise<PatientIndexPreparation> {
        const encounters = await this.transcriptAccess.encounterRepository.findByPatient(patientId);
        let hasReservation = false;
        try {
            if ((await this.modelAccess.modelConfigResolver.findInstalled(EmbeddingModel.CAPABILITY)) === null) {
                await this.modelAccess.downloader.ensureDownloaded(EmbeddingModel.CAPABILITY);
            }
            const requirements = EmbeddingIndexPreparer.createRequirements();
            await this.modelAccess.modelCache.freeExcept([EmbeddingModel.CAPABILITY]);
            const deviceState = await this.modelAccess.deviceStateReader.read();
            await this.modelAccess.modelCache.load(requirements, deviceState.memory);
            const models = this.modelAccess.modelCache.reserve(
                EmbeddingIndexPreparer.RESERVATION_OWNER,
                requirements.capabilities,
            );
            hasReservation = true;
            const model = models.get<EmbeddingModel>(EmbeddingModel.CAPABILITY);
            const nbIndexedEncounters = await this.indexMissingEncounters(encounters, model);

            return new PatientIndexPreparation(true, nbIndexedEncounters, encounters.length);
        } catch (error: unknown) {
            if (hasReservation) {
                this.modelAccess.modelCache.releaseReservations(EmbeddingIndexPreparer.RESERVATION_OWNER);
                await this.modelAccess.modelCache.freeUnreserved();
            }
            this.logger.warn('[EmbeddingIndexPreparer] preparation unavailable', {
                patientUuid: patientId,
                message: ErrorMessage.describe(error),
            });

            return new PatientIndexPreparation(false, 0, encounters.length);
        }
    }

    public async releaseModel(): Promise<void> {
        this.modelAccess.modelCache.releaseReservations(EmbeddingIndexPreparer.RESERVATION_OWNER);
        await this.modelAccess.modelCache.freeUnreserved();
    }

    private static createRequirements(): StepDemand {
        return new StepDemand({
            capabilities: [EmbeddingModel.CAPABILITY],
            estimatedRamBytes: EmbeddingIndexPreparer.ESTIMATED_RAM_BYTES,
            canUseAccelerator: false,
        });
    }

    private static getChunks(
        encounterId: string,
        drafts: readonly TranscriptChunkDraft[],
        vectors: readonly Float32Array[],
        config: EmbeddingConfig,
    ): TranscriptChunk[] {
        const chunks: TranscriptChunk[] = [];
        for (let index = 0; index < drafts.length; index += 1) {
            const draft = drafts[index] as TranscriptChunkDraft;
            const vector = vectors[index] as Float32Array;
            chunks.push(
                new TranscriptChunk({
                    encounterId,
                    speakerLabel: draft.speakerLabel,
                    text: draft.text,
                    startMs: draft.startMs,
                    endMs: draft.endMs,
                    speechTurnStartIndex: draft.speechTurnStartIndex,
                    speechTurnEndIndex: draft.speechTurnEndIndex,
                    embedding: Float32VectorCodec.encode(vector),
                    dimension: vector.length,
                    modelName: config.modelName,
                    modelVersion: config.modelVersion,
                }),
            );
        }

        return chunks;
    }

    private async getDrafts(encounter: Encounter): Promise<readonly TranscriptChunkDraft[]> {
        const transcription = await this.transcriptAccess.encounterRepository.findTranscription(encounter);
        const turns = transcription?.getSpeechTurns() ?? [];
        if (turns.length === 0) {
            return [];
        }

        return this.transcriptAccess.transcriptChunker.chunk(turns);
    }

    private async hasCurrentChunks(encounterId: string, config: EmbeddingConfig): Promise<boolean> {
        return this.transcriptAccess.transcriptChunkRepository.hasCurrentModelChunks(
            encounterId,
            config.modelName,
            config.modelVersion,
        );
    }

    private async indexEncounter(
        encounter: Encounter,
        model: EmbeddingModel,
        config: EmbeddingConfig,
    ): Promise<number> {
        const encounterId = encounter.getUuid();
        const drafts = await this.getDrafts(encounter);
        if (drafts.length === 0) {
            return 0;
        }
        const vectors = await model.getRunner().embedBatch(drafts.map((draft) => draft.text));
        const chunks = EmbeddingIndexPreparer.getChunks(encounterId, drafts, vectors, config);
        await this.transcriptAccess.transcriptChunkRepository.persistBatch(chunks);
        this.logger.debug('[EmbeddingIndexPreparer] encounter indexed', {
            encounterUuid: encounterId,
            nbChunks: chunks.length,
        });

        return chunks.length;
    }

    private async indexMissingEncounters(encounters: readonly Encounter[], model: EmbeddingModel): Promise<number> {
        const config = model.getConfig();
        let nbIndexedEncounters = 0;
        for (const encounter of encounters) {
            const encounterId = encounter.getUuid();
            try {
                if (await this.hasCurrentChunks(encounterId, config)) {
                    nbIndexedEncounters += 1;
                    continue;
                }
                if ((await this.indexEncounter(encounter, model, config)) > 0) {
                    nbIndexedEncounters += 1;
                }
            } catch (error: unknown) {
                this.logger.warn('[EmbeddingIndexPreparer] encounter indexing failed', {
                    encounterUuid: encounterId,
                    message: ErrorMessage.describe(error),
                });
            }
        }

        return nbIndexedEncounters;
    }
}

Container.register(
    EmbeddingIndexPreparer,
    () =>
        new EmbeddingIndexPreparer(
            new EmbeddingModelAccess(
                Container.get(Downloader),
                Container.get(ModelConfigResolver),
                Container.get(ModelCache),
                Container.get(SystemDeviceStateReader),
            ),
            new EncounterTranscriptAccess(
                Container.get(TranscriptChunkRepository),
                Container.get(EncounterRepository),
                Container.get(TranscriptChunker),
            ),
            Container.get(AppLogger),
        ),
);
