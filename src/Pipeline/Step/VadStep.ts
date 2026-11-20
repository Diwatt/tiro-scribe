import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { CursorUnit } from '@/Entity/CursorUnit';
import { PipelineException } from '@/Exception';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/StepKey';
import { WhisperTranscriber } from '@/InferenceModel/Asr';
import type { Vad } from '@/InferenceModel/Model';
import { PcmSampleConverter } from '@/Math';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { ReservedModels } from '../ComputeBudget/ReservedModels';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import { AsrInputPull } from '../AsrInputPull';
import { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import type { AsrRunInput } from '../Cut/AsrRunInput';
import { PipelinePhase, PipelineTimings } from '../PipelineTimings';
import type { Step } from './Step';

/**
 * VadStep - the deferred vad pass: pulls the encrypted recording through the
 * exact production stack (VadWindowFramer + Silero VAD + AudioCutter) with the
 * pull held open across units (AsrInputPull). One unit covers one audio slice
 * of unitSliceMs (~60 s, calibrated on device), persisting every run the slice
 * closed; the covered audio is the cursor. The pull belongs to ONE encounter:
 * another encounter's unit closes it and the next unit re-opens its own
 * recording. The pass replays from the beginning once per interruption - a
 * fresh pull is deterministic from a fresh VAD state, already persisted runs
 * (endMs <= cursor) are skipped, and the final card is identical to an
 * uninterrupted run, to the millisecond.
 */
export class VadStep implements Step {
    public static readonly MODEL_ID = 'vad-silero-v5';
    public static readonly MODEL_VERSION = 'silero-vad@5';
    /** [TO BE CALIBRATED ON DEVICE] runtime plus model headroom. */
    public static readonly ESTIMATED_RAM_BYTES = 64_000_000;
    /** [TO BE CALIBRATED ON DEVICE] the audio one vad unit covers. */
    public static readonly UNIT_SLICE_MS = 60_000;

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

    private pull: AsrInputPull | null = null;
    private pullEncounterId: string | null = null;

    public constructor(
        private readonly sampleConverter: PcmSampleConverter,
        private readonly cutterPolicy: AudioCutterPolicy,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
        private readonly unitSliceMs: number = VadStep.UNIT_SLICE_MS,
    ) {}

    public async isUnitReady(encounterId: string, cursor: number): Promise<boolean> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter != null && encounter.getTotalDuration() > cursor;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return (await this.spokenPhraseRepository.count({ encounterId })) > 0;
    }

    public async runUnit(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        const vad = models.get<Vad>(VadStep.MODEL_ID);
        const encounter = await this.requireEncounter(encounterId);
        const pull = await this.getOpenPull(encounter, vad);
        const timings = new PipelineTimings();
        const sliceEndMs = cursor + this.unitSliceMs;
        const runs: AsrRunInput[] = [];

        while (!pull.isExhausted() && pull.getCoveredMs() < sliceEndMs) {
            if (signal.aborted) {
                // aborted: the consumed audio is discarded, the unit persists
                // nothing and a fresh pull replays the stream deterministically
                await this.releaseResources();

                return cursor;
            }
            runs.push(...(await pull.pullChunk(timings)));
        }
        runs.push(...(await pull.flushTail(timings)));

        for (const asrInput of runs) {
            if (asrInput.endMs <= cursor) {
                continue; // already persisted before the interruption: replayed only to rebuild the cut state
            }
            // the deterministic bounds replace the rows of the same range, so a replay never duplicates a run
            await this.spokenPhraseRepository.replacePhrasesStartingBetween(
                encounterId,
                asrInput.startMs,
                asrInput.endMs,
                [SpokenPhrase.create(encounterId, asrInput.startMs, asrInput.endMs, this.modelVersion)],
            );
        }

        const newCursor = pull.isExhausted() ? encounter.getTotalDuration() : Math.max(cursor, pull.getCoveredMs());

        this.logger.debug('[VadStep] unit done', {
            encounterUuid: encounterId,
            coveredMs: newCursor,
            nbRuns: runs.length,
            decryptMs: timings.getMs(PipelinePhase.Decrypt),
            vadMs: timings.getMs(PipelinePhase.Vad),
        });

        return newCursor;
    }

    /** The open pull of the pass: the worker releases it when the pass stops
     * or drains, and the next pass replays from the recording's beginning. */
    public async releaseResources(): Promise<void> {
        if (this.pull == null) {
            return;
        }
        const pull = this.pull;
        this.pull = null;
        this.pullEncounterId = null;
        await pull.close();
    }

    /** The phrase map is rebuilt from the recording, the source of truth: an
     * invalidation replay releases the open pull, deletes the rows and
     * re-pulls the whole stream. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.releaseResources();
        await this.spokenPhraseRepository.getEntityManager().nativeDelete(SpokenPhrase, { encounterId });
    }

    /** The pull belongs to one encounter: another encounter's unit or a pull
     * closed by an internal error drops the held one. */
    private async getOpenPull(encounter: Encounter, vad: Vad): Promise<AsrInputPull> {
        const isAnotherEncounter = this.pull != null && this.pullEncounterId !== encounter.getUuid();
        if (isAnotherEncounter || (this.pull?.isClosed() ?? false)) {
            await this.releaseResources();
        }
        if (this.pull == null) {
            this.pull = await AsrInputPull.open(vad, this.sampleConverter, this.cutterPolicy, this.getEncryptedPathOf(encounter));
            this.pullEncounterId = encounter.getUuid();
        }

        return this.pull;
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

Container.register(
    VadStep,
    () =>
        new VadStep(
            Container.get(PcmSampleConverter),
            AudioCutterPolicy.createForAsr(WhisperTranscriber.WINDOW_MS),
            Container.get(SpokenPhraseRepository),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
        ),
);
