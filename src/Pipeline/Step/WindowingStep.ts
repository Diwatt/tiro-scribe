import type { AppLogger } from '@/Core/AppLogger';
import { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { StepKey } from '@/Entity/StepKey';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { ThrottleStopToken } from '../ComputeBudget/ThrottleStopToken';
import type { Step } from './Step';
import { StepResult } from './StepResult';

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

    public async run(
        encounter: Encounter,
        queueItem: QueueItem,
        fromOffset: number,
        stopToken: ThrottleStopToken,
    ): Promise<StepResult> {
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounter.getUuid());
        const em = this.asrWindowRepository.getEntityManager();

        let windowIndex = fromOffset;
        for (; windowIndex < phrases.length; windowIndex++) {
            if (stopToken.isStopRequested()) {
                break;
            }
            const phrase = phrases[windowIndex];
            if (phrase == null) {
                break;
            }
            em.persist(AsrWindow.create(encounter.getUuid(), windowIndex, phrase.getStartMs(), phrase.getEndMs()));
        }

        queueItem.setProcessingOffset(windowIndex);
        queueItem.setModelVersion(this.modelVersion);
        queueItem.setProgressPercent(phrases.length > 0 ? Math.round((windowIndex / phrases.length) * 100) : queueItem.getProgressPercent());
        await em.flush(); // every emitted window + the cursor in one Unit of Work

        this.logger.debug('[WindowingStep] windows emitted', {
            encounterUuid: encounter.getUuid(),
            nbWindows: windowIndex,
        });

        return StepResult.create(windowIndex, windowIndex >= phrases.length);
    }

    /** Windows are never rewritten, only deleted: an invalidation replay
     * re-emits the whole list from the (new) phrase map. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.asrWindowRepository.getEntityManager().nativeDelete(AsrWindow, { encounterId });
    }
}
