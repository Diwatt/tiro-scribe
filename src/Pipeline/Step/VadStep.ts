import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import { CursorUnit } from '@/Entity/CursorUnit';
import { PipelineException } from '@/Exception';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/StepKey';
import type { Vad } from '@/InferenceModel/Model';
import type { PcmSampleConverter } from '@/Math';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { BorrowedModels } from '../ComputeBudget/BorrowedModels';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import { AsrInputSource } from '../AsrInputSource';
import type { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import { PipelineTimings } from '../PipelineTimings';
import type { Step } from './Step';

/**
 * VadStep - the deferred vad pass: pulls the encrypted recording through the
 * exact production stack (VadWindowFramer + Silero VAD + AudioCutter) and
 * persists ONE closed run per unit (the budget consults the device between
 * runs). The pull is deterministic from a fresh VAD state, so every unit
 * replays the stream from the beginning - inputs already persisted (endMs <=
 * cursor) are discarded - and the final card is identical to an uninterrupted
 * run, to the millisecond. The cursor is the covered duration: "the file is
 * not covered yet" is the persisted judge of a ready unit.
 */
export class VadStep implements Step {
    public static readonly MODEL_ID = 'vad-silero-v5';
    public static readonly MODEL_VERSION = 'silero-vad@5';
    /** [TO BE CALIBRATED ON DEVICE] runtime plus model headroom. */
    public static readonly ESTIMATED_RAM_BYTES = 64_000_000;

    public readonly key = StepKey.Vad;
    public readonly dependsOn: readonly StepKey[] = [];
    public readonly cursorUnit = CursorUnit.Ms;
    public readonly modelVersion = VadStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;
    public readonly needs: StepNeeds = new StepNeeds({
        modelId: VadStep.MODEL_ID,
        estimatedRamBytes: VadStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    public async isUnitReady(encounterId: string, fromOffset: number): Promise<boolean> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter != null && encounter.getTotalDuration() > fromOffset;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return (await this.spokenPhraseRepository.count({ encounterId })) > 0;
    }

    public async runUnit(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: BorrowedModels,
        signal: AbortSignal,
    ): Promise<number> {
        const vad = models.get<Vad>(VadStep.MODEL_ID);
        const encounter = await this.requireEncounter(encounterId);
        const inputSource = new AsrInputSource(vad, this.sampleConverter, this.cutterPolicy);
        const timings = new PipelineTimings();
        let newCursor = encounter.getTotalDuration(); // no run left beyond the cursor: the unit is done

        for await (const asrInput of inputSource.pull(this.getEncryptedPathOf(encounter), timings)) {
            if (asrInput.endMs <= cursor) {
                continue; // already persisted before the interruption: replayed only to rebuild the VAD state
            }
            if (signal.aborted) {
                return cursor; // aborted: the interrupted unit persists nothing, the replay is idempotent
            }
            // one unit: the first closed run past the cursor
            // the deterministic bounds replace the rows of the same range, so a replay never duplicates a run
            await this.spokenPhraseRepository.replacePhrasesStartingBetween(
                encounterId,
                asrInput.startMs,
                asrInput.endMs,
                [SpokenPhrase.create(encounterId, asrInput.startMs, asrInput.endMs, this.modelVersion)],
            );
            newCursor = asrInput.endMs;
            break;
        }

        this.logger.debug('[VadStep] unit done', {
            encounterUuid: encounterId,
            coveredMs: newCursor,
            decryptMs: timings.getDecryptMs(),
            vadMs: timings.getVadMs(),
        });

        return newCursor;
    }

    /** Nothing is held open across units: every unit rebuilds the VAD state
     * from the recording, the source of truth. */
    public async releaseResources(): Promise<void> {}

    /** The phrase map is rebuilt from the recording, the source of truth: an
     * invalidation replay deletes the rows and re-pulls the whole stream. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.spokenPhraseRepository.getEntityManager().nativeDelete(SpokenPhrase, { encounterId });
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The vad step found no encounter ${encounterId}`);
        }

        return encounter;
    }

    private getEncryptedPathOf(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }
}
