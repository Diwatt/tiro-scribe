import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/StepKey';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import type { Step } from './Step';

/**
 * SegmentingStep - the asr segment planner over the vad phrase map: one job
 * emits EVERY AsrSegment whose bounds are fixed past the cursor, without ever
 * rewriting an emitted segment (the live lot (e) prerequisite) - the planner
 * only re-arranges persisted rows, its compute is negligible. The fills of
 * several runs into one <=30 s segment are the packing acceleration, disabled
 * until the WER validation (frozen decision) — one run per segment until then.
 */
export class SegmentingStep implements Step {
    /** The version of the planning rules, not a model: this step runs no
     * inference, it re-arranges the vad step's phrase map into asr segments. */
    public static readonly MODEL_VERSION = 'segment-plan@v3';

    public readonly key = StepKey.Segmenting;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Vad];
    public readonly cursorUnit = CursorUnit.SegmentIndex;
    public readonly modelVersion = SegmentingStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = true;
    public readonly isAudioRequired = false;
    public readonly supersededVersions: readonly string[] = [];
    public readonly requirements: StepRequirements = new StepRequirements({
        capabilities: [],
        estimatedRamBytes: 0,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly logger: AppLogger,
    ) {}

    public isEnabledFor(): boolean {
        return true;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.asrSegmentRepository.existsAtIndex(encounterId, 0);
    }

    public async getPersistedCursorOf(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const nbPhrases = await this.spokenPhraseRepository.count({ encounterId });

        return nbPhrases > cursor;
    }

    public async runJob(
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
            return cursor; // no fixed bounds beyond the cursor: the job is done
        }

        // one job: every segment whose bounds are fixed past the cursor
        const segments = phrases
            .slice(cursor)
            .map((phrase, offset) =>
                AsrSegment.create(encounterId, cursor + offset, phrase.getStartMs(), phrase.getEndMs()),
            );
        await this.asrSegmentRepository.persistMany(segments); // the worker checkpoints the cursor after the job

        this.logger.debug('[SegmentingStep] segments emitted', {
            encounterUuid: encounterId,
            fromSegmentIndex: cursor,
            nbSegments: phrases.length - cursor,
        });

        return phrases.length;
    }

    /** Nothing is held open across jobs: the planner only reads persisted rows. */
    public async releaseResources(): Promise<void> {
        // no resource to release: the planner only reads persisted rows
    }

    /** Segments are never rewritten, only deleted: an invalidation replay
     * re-emits the whole list from the (new) phrase map. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.asrSegmentRepository.deleteByEncounter(encounterId);
    }
}

Container.register(
    SegmentingStep,
    () =>
        new SegmentingStep(
            Container.get(SpokenPhraseRepository),
            Container.get(AsrSegmentRepository),
            Container.get(AppLogger),
        ),
);
