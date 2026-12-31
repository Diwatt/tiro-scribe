import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { StepKey } from '@/Entity/Value/StepKey';
import { EmbeddingModel, ModelConfigResolver } from '@/InferenceModel';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';
import { TranscriptChunker } from '../Chunking/TranscriptChunker';
import type { TranscriptChunkDraft } from '../Chunking/Value/TranscriptChunkDraft';
import { ModelCache } from '../ModelLoading/ModelCache';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
import type { Step } from './Step';

/**
 * EmbeddingIndexStep - indexes the attributed transcript into TranscriptChunk
 * rows (docs/EMBEDDINGS.md § 6): one job per encounter, idempotent for the
 * current model, and best-effort while `embedding` is not installed - no job
 * means no failure.
 */
export class EmbeddingIndexStep implements Step {
    public static readonly CONTRACT_VERSION = 'embedding-index@1.0.0';
    /** [TO BE CALIBRATED ON DEVICE] the MiniLM encoder plus tokenizer buffers. */
    public static readonly ESTIMATED_RAM_BYTES = 160_000_000;

    public readonly key = StepKey.EmbeddingIndex;
    public readonly dependsOn: readonly StepKey[] = [StepKey.SpeakerAttribution];
    public readonly cursorUnit = CursorUnit.ClipIndex;
    public readonly modelVersion = EmbeddingIndexStep.CONTRACT_VERSION;
    public readonly isCoveredByExistingTranscription = false;
    public readonly isAudioRequired = false;
    public readonly supersededVersions: readonly string[] = [];
    public readonly requirements: StepDemand = new StepDemand({
        capabilities: [EmbeddingModel.CAPABILITY],
        estimatedRamBytes: EmbeddingIndexStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly chunker: TranscriptChunker,
        private readonly repository: TranscriptChunkRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly modelCache: ModelCache,
        private readonly logger: AppLogger,
    ) {}

    public isEnabledFor(): boolean {
        return true;
    }

    public async clearOutput(encounterId: string): Promise<void> {
        await this.repository.deleteForEncounter(encounterId);
    }

    public async getPersistedCursor(encounter: Encounter): Promise<number> {
        return (await this.hasPersistedOutput(encounter.getUuid())) ? 1 : 0;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        const config = await this.modelConfigResolver.findInstalled(EmbeddingModel.CAPABILITY);
        if (config === null) {
            return false;
        }

        return this.repository.hasCurrentModelChunks(encounterId, config.id, config.version);
    }

    /** One job per encounter, ready at cursor zero; the model check reads the
     * local entry only, the queue never waits on the network. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        if (cursor !== 0) {
            return false;
        }
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter === null) {
            return false;
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        if (transcription === null || transcription.getSpeechTurns().length === 0) {
            return false;
        }

        return (await this.modelConfigResolver.findInstalled(EmbeddingModel.CAPABILITY)) !== null;
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted || cursor !== 0) {
            return cursor;
        }
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter === null) {
            return cursor;
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        if (transcription === null) {
            return cursor + 1;
        }
        const model = models.get<EmbeddingModel>(EmbeddingModel.CAPABILITY);
        const config = model.getConfig();
        if (await this.repository.hasCurrentModelChunks(encounterId, config.modelName, config.modelVersion)) {
            this.logger.debug('[EmbeddingIndexStep] chunks already current', { encounterUuid: encounterId });

            return cursor + 1;
        }
        const drafts = this.chunker.chunk(transcription.getSpeechTurns());
        if (drafts.length === 0) {
            this.logger.debug('[EmbeddingIndexStep] no chunk to index', { encounterUuid: encounterId });

            return cursor + 1;
        }
        const startedAtMs = Date.now();
        await this.modelCache.freeExcept([EmbeddingModel.CAPABILITY]);
        const vectors = await model.getRunner().embedBatch(drafts.map((draft) => draft.text));
        if (signal.aborted) {
            return cursor;
        }
        const chunks = this.getChunks(encounterId, drafts, vectors, config.modelName, config.modelVersion);
        await this.repository.persistBatch(chunks);
        this.logger.debug('[EmbeddingIndexStep] chunks persisted', {
            encounterUuid: encounterId,
            nbChunks: chunks.length,
            durationMs: Date.now() - startedAtMs,
        });

        return cursor + 1;
    }

    private getChunks(
        encounterId: string,
        drafts: readonly TranscriptChunkDraft[],
        vectors: readonly Float32Array[],
        modelName: string,
        modelVersion: string,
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
                    modelName,
                    modelVersion,
                }),
            );
        }

        return chunks;
    }
}

Container.register(
    EmbeddingIndexStep,
    () =>
        new EmbeddingIndexStep(
            Container.get(TranscriptChunker),
            Container.get(TranscriptChunkRepository),
            Container.get(EncounterRepository),
            Container.get(ModelConfigResolver),
            Container.get(ModelCache),
            Container.get(AppLogger),
        ),
);
