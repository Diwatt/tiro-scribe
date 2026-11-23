import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { StepKey } from '@/Entity/StepKey';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { ReservedModels } from '../ModelLoading/ReservedModels';
import type { Step } from './Step';

/**
 * WindowingStep - the asr window planner over the vad phrase map: one unit
 * emits EVERY AsrWindow whose bounds are fixed past the cursor, without ever
 * rewriting an emitted window (the live lot (e) prerequisite) - the planner
 * only re-arranges persisted rows, its compute is negligible. The fills of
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
    public readonly needs: StepNeeds = new StepNeeds({ capability: null, estimatedRamBytes: 0, canUseAccelerator: false });

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly logger: AppLogger,
    ) {}

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.asrWindowRepository.existsAtIndex(encounterId, 0);
    }

    public async isUnitReady(encounterId: string, cursor: number): Promise<boolean> {
        const nbPhrases = await this.spokenPhraseRepository.count({ encounterId });

        return nbPhrases > cursor;
    }

    public async runUnit(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        _models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything was emitted
        }
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        if (phrases.length <= cursor) {
            return cursor; // no fixed bounds beyond the cursor: the unit is done
        }

        // one unit: every window whose bounds are fixed past the cursor
        const em = this.asrWindowRepository.getEntityManager();
        for (const [offset, phrase] of phrases.slice(cursor).entries()) {
            em.persist(AsrWindow.create(encounterId, cursor + offset, phrase.getStartMs(), phrase.getEndMs()));
        }
        await em.flush(); // the worker checkpoints the cursor after the unit

        this.logger.debug('[WindowingStep] windows emitted', {
            encounterUuid: encounterId,
            fromWindowIndex: cursor,
            nbWindows: phrases.length - cursor,
        });

        return phrases.length;
    }

    /** Nothing is held open across units: the planner only reads persisted rows. */
    public async releaseResources(): Promise<void> {
        // no resource to release: the planner only reads persisted rows
    }

    /** Windows are never rewritten, only deleted: an invalidation replay
     * re-emits the whole list from the (new) phrase map. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.asrWindowRepository.getEntityManager().nativeDelete(AsrWindow, { encounterId });
    }
}

Container.register(
    WindowingStep,
    () =>
        new WindowingStep(
            Container.get(SpokenPhraseRepository),
            Container.get(AsrWindowRepository),
            Container.get(AppLogger),
        ),
);
