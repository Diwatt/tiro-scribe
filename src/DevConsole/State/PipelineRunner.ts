import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { NoActiveTherapistException } from '@/Exception';
import { PipelineAssembly } from '@/Pipeline';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { PipelineRunSnapshot } from '../Data/PipelineRunSnapshot';

/**
 * PipelineRunner – DEV ONLY, the socle-lot demonstration: runs the pipeline
 * worker (vad → plan → asr per window, checkpoint + resume) over an encrypted
 * recording through the compute budget guichet. The socle itself is the shared
 * PipelineAssembly - the same composition the app boots - the runner only
 * drives it for one encounter and measures the run.
 */
export class PipelineRunner {
    public readonly state$ = observable(PipelineRunSnapshot.create());

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrWindowRepository: AsrWindowRepository,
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

    private async processQueueFor(encounter: Encounter): Promise<number> {
        const assembly = Container.get(PipelineAssembly);
        await assembly.queue.ensureQueueForEncounter(encounter);
        await assembly.invalidator.invalidateOutdatedSteps();

        return assembly.worker.processPending();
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
            Container.get(AppLogger),
        ),
);
