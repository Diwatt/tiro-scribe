import type { AppLogger } from '@/Core/AppLogger';
import { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { StepKey } from '@/Entity/StepKey';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { BorrowedModels } from '../ComputeBudget/BorrowedModels';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { Step } from './Step';

/**
 * WindowingStep - the asr window planner over the vad phrase map: emits one
 * AsrWindow per SpokenPhrase whose bounds are fixed, up to the vad cursor, without
 * ever rewriting an emitted window (the live lot (e) prerequisite). The fills of
 * several runs into one <=30 s window are the packing acceleration, disabled
 * until the WER validation (frozen decision) — one run per window until then.
 */
export class WindowingStep implements Step {
    /** The version of the planning rules, not a model: this step runs no
     * inference, it re-arranges the vad step's phrase map into asr windows. */
    public static readonly MODEL_VERSION = 'window-plan@v3';

    public readonly key = StepKey.Windowing;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Vad];
    public readonly cursorUnit = CursorUnit.WindowIndex;
    public readonly modelVersion = WindowingStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;
    public readonly needs: StepNeeds = new StepNeeds({ modelId: null, estimatedRamBytes: 0, canUseAccelerator: false });

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly logger: AppLogger,
    ) {}

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.asrWindowRepository.existsAtIndex(encounterId, 0);
    }

    public async isUnitReady(encounterId: string, fromOffset: number): Promise<boolean> {
        const nbPhrases = await this.spokenPhraseRepository.count({ encounterId });

        return nbPhrases > fromOffset;
    }

    public async runUnit(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        _models: BorrowedModels,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything was emitted
        }
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        const phrase = phrases[cursor];
        if (phrase == null) {
            return cursor; // no run beyond the cursor: the unit is done
        }

        const em = this.asrWindowRepository.getEntityManager();
        em.persist(AsrWindow.create(encounterId, cursor, phrase.getStartMs(), phrase.getEndMs()));
        await em.flush(); // one window per unit; the cursor follows with the worker's checkpoint

        this.logger.debug('[WindowingStep] window emitted', {
            encounterUuid: encounterId,
            windowIndex: cursor,
        });

        return cursor + 1;
    }

    /** Nothing is held open across units: the planner only reads persisted rows. */
    public async releaseResources(): Promise<void> {}

    /** Windows are never rewritten, only deleted: an invalidation replay
     * re-emits the whole list from the (new) phrase map. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.asrWindowRepository.getEntityManager().nativeDelete(AsrWindow, { encounterId });
    }
}
