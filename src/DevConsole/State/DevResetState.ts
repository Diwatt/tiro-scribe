import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { DevDatabaseResetter } from '../Reset/DevDatabaseResetter';
import { DevResetPhase, DevResetSnapshot } from '../Value/DevResetSnapshot';

/** ViewModel of the Reset card: explicit confirmation first, then the wipe; a
 * failure is shown on the card, a success hands back to the gate route. */
export class DevResetState {
    public readonly state$ = observable(new DevResetSnapshot());

    public constructor(
        private readonly resetter: DevDatabaseResetter,
        private readonly logger: AppLogger,
    ) {}

    public requestReset(): void {
        this.state$.assign({ phase: DevResetPhase.Confirming, error: null });
    }

    public cancelReset(): void {
        this.state$.assign({ phase: DevResetPhase.Idle, error: null });
    }

    public async confirmReset(onDone: () => void): Promise<void> {
        this.state$.assign({ phase: DevResetPhase.Running, error: null });
        try {
            const nbDeletedFiles = await this.resetter.reset();
            this.state$.assign({ phase: DevResetPhase.Idle, nbDeletedFiles });
            onDone();
        } catch (error) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[DevResetState] reset failed', { message });
            this.state$.assign({ phase: DevResetPhase.Failed, error: message });
        }
    }
}

Container.register(
    DevResetState,
    () => new DevResetState(Container.get(DevDatabaseResetter), Container.get(AppLogger)),
);
