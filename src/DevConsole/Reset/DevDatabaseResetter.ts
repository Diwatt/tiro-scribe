import { DevSettings } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { ModelCache, PipelineActivity, PipelineLifecycle, PipelineWorker, StepJobThrottler } from '@/Pipeline';
import { AppStartup } from '@/ViewModel/Start/AppStartup';
import { VaultFileStore } from '@/ViewModel/Start/VaultFileStore';
import { DevResetException } from '../Exception/DevResetException';
import { E2eScenarioState } from '../State/E2eScenarioState';
import { StepRunState } from '../State/StepRunState';
import { SyntheticMicrophoneState } from '../State/SyntheticMicrophoneState';
import { StepByStepRunner } from '../StepRun/StepByStepRunner';
import { DevResetFilePurger } from './DevResetFilePurger';

/**
 * DevDatabaseResetter - the hot full wipe behind the DevConsole Reset button.
 * The JS context reloads at the end: the native expo-sqlite cache cannot hand
 * back a live connection to the just-deleted database in the same process.
 */
export class DevDatabaseResetter {
    public constructor(
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly syntheticMicrophone: SyntheticMicrophoneState,
        private readonly e2eScenarioState: E2eScenarioState,
        private readonly vaultLifecycle: VaultFileStore,
        private readonly filePurger: DevResetFilePurger,
        private readonly logger: AppLogger,
        private readonly reloadApp: () => void,
    ) {}

    /** @throws {DevResetException} When a scenario is running. */
    public async reset(): Promise<number> {
        if (this.e2eScenarioState.isRunning()) {
            throw new DevResetException('A scenario is running: stop it before resetting the database', 'E2E_ALREADY_RUNNING');
        }
        await this.pipelineLifecycle.stop();
        if (this.syntheticMicrophone.isArmed$.get()) {
            await this.syntheticMicrophone.uninstall();
        }
        await Database.close();
        await Database.reset();
        await this.vaultLifecycle.resetVaultFiles();
        const nbDeletedFiles = await this.filePurger.purge();
        this.renewSingletons();
        this.logger.warn('[DevDatabaseResetter] database reset', { nbDeletedFiles });
        this.reloadApp();

        return nbDeletedFiles;
    }

    /** Dropping the pre-wipe instances: the throttle's cooldown state, the
     * worker's wiring, the model cache, the published activity and the boot
     * state all restart fresh on the gate. */
    private renewSingletons(): void {
        Container.renew(StepJobThrottler);
        Container.renew(PipelineWorker);
        Container.renew(StepByStepRunner);
        Container.renew(StepRunState);
        Container.renew(ModelCache);
        Container.renew(PipelineActivity);
        Container.renew(AppStartup);
    }
}

Container.register(
    DevDatabaseResetter,
    () =>
        new DevDatabaseResetter(
            Container.get(PipelineLifecycle),
            Container.get(SyntheticMicrophoneState),
            Container.get(E2eScenarioState),
            Container.get(VaultFileStore),
            Container.get(DevResetFilePurger),
            Container.get(AppLogger),
            // SAFETY: DevSettings.reload is a no-op outside __DEV__ and this
            // console never ships in a release bundle (Metro blockList).
            () => DevSettings.reload('DevConsole Reset'),
        ),
);
