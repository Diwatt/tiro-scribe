import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { NoActiveTherapistException } from '@/Exception';
import { PipelineLifecycle } from '@/Pipeline';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { PipelineRunSnapshot } from '../Data/PipelineRunSnapshot';

/**
 * PipelineRunner – DEV ONLY, the socle-lot demonstration: drives the shared
 * PipelineLifecycle (the same single loop the app runs) for one encounter and
 * measures the run. It never touches the worker directly: the lifecycle owns
 * the drain, so a dev run can never open a second loop over the app's one.
 */
export class PipelineRunner {
    public readonly state$ = observable(PipelineRunSnapshot.create());

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly lifecycle: PipelineLifecycle,
        private readonly logger: AppLogger,
    ) {}

    public get isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public async run(encryptedPath: string): Promise<void> {
        this.state$.assign({ isLoading: true, status: 'resolving encounter', error: null });
        const startedAt = Date.now();

        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist == null) {
                throw new NoActiveTherapistException();
            }
            const encounter = await this.encounterRepository.findOrCreateForRecording(
                encryptedPath,
                therapist.getUuid(),
            );
            this.state$.encounterUuid.set(encounter.getUuid());

            this.state$.status.set('running step queue');
            const nbUnits = await this.processQueueFor(encounter);

            const spokenPhrases = await this.spokenPhraseRepository.findByEncounter(encounter.getUuid());
            const windows = await this.asrWindowRepository.findByEncounter(encounter.getUuid());
            this.state$.assign({
                isLoading: false,
                status: 'done',
                nbUnits,
                nbSpokenPhrases: spokenPhrases.length,
                nbWindows: windows.length,
            });
            this.logger.info('[PipelineRunner] queue drained', {
                encounterUuid: encounter.getUuid(),
                nbUnits,
                nbSpokenPhrases: spokenPhrases.length,
                nbWindows: windows.length,
                elapsedMs: Date.now() - startedAt,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.assign({ isLoading: false, status: 'failed', error: message });
            this.logger.error('[PipelineRunner] failed', { message });
        }
    }

    /** The lifecycle drives the drain: the runner subscribes to the
     * drain-finished events, wake enqueues the encounter into the single
     * loop and whenIdle resolves with the queue drained out - the last
     * notification lands before that, so the count is complete. */
    private async processQueueFor(encounter: Encounter): Promise<number> {
        let nbUnits = 0;
        const unsubscribe = this.lifecycle.onDrainFinished((units) => {
            nbUnits += units;
        });
        try {
            this.lifecycle.processNewEncounter(encounter.getUuid());
            await this.lifecycle.whenIdle();
        } finally {
            unsubscribe();
        }

        return nbUnits;
    }
}

Container.register(
    PipelineRunner,
    () =>
        new PipelineRunner(
            Container.get(EncounterRepository),
            Container.get(TherapistRepository),
            Container.get(SpokenPhraseRepository),
            Container.get(AsrWindowRepository),
            Container.get(PipelineLifecycle),
            Container.get(AppLogger),
        ),
);
