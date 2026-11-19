import type { AppLogger } from '@/Core/AppLogger';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/StepKey';
import type { Vad } from '@/InferenceModel/Model';
import type { PcmSampleConverter } from '@/Math';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { AsrInputSource } from '../AsrInputSource';
import type { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import { PipelineTimings } from '../PipelineTimings';
import type { ThrottleStopToken } from '../ComputeBudget/ThrottleStopToken';
import type { Step } from './Step';
import { StepResult } from './StepResult';

/**
 * VadStep - the deferred vad pass: pulls the encrypted recording through the
 * exact production stack (VadWindowFramer + Silero VAD + AudioCutter) and
 * persists every closed run as a SpokenPhrase. The pull is deterministic from a
 * fresh VAD state, so a resume replays the stream from the beginning once —
 * inputs already persisted (endMs <= cursor) are discarded, later ones are
 * written — and the final card is identical to an uninterrupted run, to the
 * millisecond. The cursor is the end of the last closed run, and each checkpoint
 * writes the run and the cursor in one Unit of Work.
 */
export class VadStep implements Step {
    /** Constant until the model catalogue carries the artifact identity (T2). */
    public static readonly MODEL_VERSION = 'silero-vad@5';

    public readonly key = StepKey.Vad;
    public readonly dependsOn: readonly StepKey[] = [];
    public readonly cursorUnit = CursorUnit.Ms;
    public readonly modelVersion = VadStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;

    public constructor(
        private readonly vadProvider: () => Promise<Vad>,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly logger: AppLogger,
    ) {}

    /** The pass itself decides from the stream, not from a cursor. */
    public async isUnitReady(_encounterId: string, _fromOffset: number): Promise<boolean> {
        return true;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return (await this.spokenPhraseRepository.count({ encounterId })) > 0;
    }

    public async run(
        encounter: Encounter,
        queueItem: QueueItem,
        fromOffset: number,
        stopToken: ThrottleStopToken,
    ): Promise<StepResult> {
        const vad = await this.vadProvider();
        const inputSource = new AsrInputSource(vad, this.sampleConverter, this.cutterPolicy);
        const timings = new PipelineTimings();
        let newOffset = fromOffset;
        let isComplete = true;

        for await (const asrInput of inputSource.pull(queueItem.getEncryptedAudioPath(), timings)) {
            if (asrInput.endMs <= fromOffset) {
                continue; // already persisted before the interruption: replayed only to rebuild the VAD state
            }
            if (stopToken.isStopRequested()) {
                isComplete = false; // the replay re-pulls the stream from the start, so stopping here is safe
                break;
            }
            const run = SpokenPhrase.create(encounter.getUuid(), asrInput.startMs, asrInput.endMs, this.modelVersion);
            const em = this.spokenPhraseRepository.getEntityManager();
            em.persist(run);
            queueItem.setProcessingOffset(asrInput.endMs);
            queueItem.setModelVersion(this.modelVersion);
            await em.flush(); // one run + the cursor in one Unit of Work
            newOffset = asrInput.endMs;
        }

        this.logger.debug('[VadStep] pass done', {
            encounterUuid: encounter.getUuid(),
            cursorMs: newOffset,
            decryptMs: timings.getDecryptMs(),
            vadMs: timings.getVadMs(),
        });

        return StepResult.create(newOffset, isComplete);
    }

    /** The phrase map is rebuilt from the recording, the source of truth: an
     * invalidation replay deletes the rows and re-pulls the whole stream. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.spokenPhraseRepository.getEntityManager().nativeDelete(SpokenPhrase, { encounterId });
    }
}
