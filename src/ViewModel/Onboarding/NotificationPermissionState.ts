import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { NativeNotificationPermissionRequester, NotificationPermissionAnswer } from '@/Service';
import { AbstractStepState } from './AbstractStepState';

/**
 * NotificationPermissionState - the onboarding decision on the posting
 * notification: the card offers the system request or a decline, and once
 * answered the card never comes back. A refusal answers too: the background
 * service runs without the notification anyway.
 */
export class NotificationPermissionState extends AbstractStepState {
    public readonly hasAnswered$ = observable<boolean>(false);
    public readonly isGranted$ = observable<boolean>(false);

    /** The platform never changes at runtime, so the eligibility is read once. */
    public readonly isEligible: boolean;

    public constructor(
        logger: AppLogger,
        private readonly permission: NativeNotificationPermissionRequester,
    ) {
        super(logger);
        this.isEligible = permission.isEligible;
    }

    /** The main card button: opens the system dialog and records whatever
     * the user answered - granted or refused, the card is done either way. */
    public async request(): Promise<void> {
        if (this.hasAnswered$.get()) {
            return;
        }
        await this.runAsyncAction(async () => {
            const granted = (await this.permission.request()) === NotificationPermissionAnswer.Granted;
            this.isGranted$.set(granted);
            this.hasAnswered$.set(true);
            this.logger.debug('[NotificationPermissionState] answered', { granted });
        });
    }

    /** The later button: refuses the card without the dialog, the wizard
     * goes on - the answer is given without the permission being asked. */
    public decline(): void {
        if (this.hasAnswered$.get()) {
            return;
        }
        this.isGranted$.set(false);
        this.hasAnswered$.set(true);
        this.logger.debug('[NotificationPermissionState] declined');
    }

    public reset(): void {
        super.reset();
        this.hasAnswered$.set(false);
        this.isGranted$.set(false);
    }
}

Container.register(
    NotificationPermissionState,
    () => new NotificationPermissionState(Container.get(AppLogger), Container.get(NativeNotificationPermissionRequester)),
);
