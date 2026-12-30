import { computed, type ObservableComputed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity/Therapist';
import { type AccountCreationResult, AccountState } from './AccountState';
import { NotificationPermissionState } from './NotificationPermissionState';
import { OnboardingStep, type PendingTherapistProvider } from './OnboardingStep';
import { ProfileState } from './ProfileState';
import { RecoveryKitStepState } from './RecoveryKitStepState';
import { VoiceState } from './VoiceState';

/** Re-export for consumers. */
export type {
    OnboardingStep,
    PendingPasswordProvider,
    PendingTherapistProvider,
    ValidationResult,
} from './OnboardingStep';

/**
 * OnboardingState – ViewModel for the onboarding wizard. Orchestrates flow via Entity (Therapist),
 * Database (MikroORM), and Service (VoiceCalibrator). Manages observables and RecoveryKitExporter (UI-bound).
 */
export class OnboardingState implements PendingTherapistProvider {
    /** Number of steps in the onboarding wizard (progress UI). */
    public static readonly STEPS = Object.keys(OnboardingStep).length / 2; // enum has both keys and values
    /** The steps the wizard renders, in order; the former Profile step is gone. */
    public static readonly VISIBLE_STEPS: readonly OnboardingStep[] = [
        OnboardingStep.Account,
        OnboardingStep.Voice,
        OnboardingStep.Recovery,
    ];

    /** The 1-based position the wizard shows for a step; an unknown step falls back to the first. */
    public static getStepPosition(step: OnboardingStep): number {
        const index = OnboardingState.VISIBLE_STEPS.indexOf(step);
        if (index < 0) {
            return 1;
        }

        return index + 1;
    }

    public readonly step$ = observable<OnboardingStep>(OnboardingStep.Account);

    // aggregated values derived from the child states
    public readonly error$: ObservableComputed<string | undefined>;
    public readonly isBusy$: ObservableComputed<boolean>;

    private readonly pendingTherapist = observable<Therapist | null>(null);
    private readonly pendingPassword = observable<string | null>(null);

    public constructor(
        public readonly account: AccountState,
        public readonly profile: ProfileState,
        public readonly voice: VoiceState,
        public readonly recovery: RecoveryKitStepState,
        public readonly notificationPermission: NotificationPermissionState,
        private readonly logger: AppLogger,
    ) {
        // aggregate values that depend on all children
        const children = [this.account, this.profile, this.voice, this.recovery, this.notificationPermission] as const;
        this.error$ = computed(() => {
            for (const s of children) {
                const e = s.error$.get();
                if (e) {
                    return e;
                }
            }
            return undefined;
        });
        this.isBusy$ = computed(() => children.some((s) => s.isBusy$.get()));

        // remaining wiring
        this.setupBindings();
    }

    /**
     * Implements PendingTherapistProvider contract.
     */
    public getPendingTherapist(): Therapist | null {
        return this.pendingTherapist.get();
    }

    /**
     * Implements PendingPasswordProvider contract.
     */
    public getPendingPassword(): string | null {
        return this.pendingPassword.get();
    }

    public goToStep(step: OnboardingStep): void {
        this.logger.debug('[OnboardingState] goToStep', { step, stepBefore: this.step$.get() });
        this.step$.set(step);
        if (step === OnboardingStep.Voice) {
            // VoiceState handles permission errors itself
            void this.voice.checkPermission();
            this.voice.ensureSpeakerModel().catch(() => {
                // swallow; voice state already updates global activity status
            });
        }
    }

    public reset(): void {
        this.logger.debug('[OnboardingState] reset', { stepBefore: this.step$.get() });
        this.step$.set(OnboardingStep.Account);
        this.pendingTherapist.set(null);
        this.pendingPassword.set(null);
        this.account.reset();
        this.profile.reset();
        this.voice.reset();
        this.recovery.reset();
        this.notificationPermission.reset();
    }

    public handleAccountSuccess(result: AccountCreationResult): void {
        this.pendingTherapist.set(result.therapist);
        this.pendingPassword.set(result.password);
        this.recovery.recoveryCode$.set(result.recoveryCode);
        this.step$.set(OnboardingStep.Voice);
        // VoiceState handles permission errors itself
        void this.voice.checkPermission();
        this.voice.ensureSpeakerModel().catch(() => {
            // errors are surfaced by the voice state itself
        });
    }

    /**
     * Helper that attaches event handlers to every sub‑state in a consistent way.
     * Pulling this out keeps the constructor lean and improves readability.
     */
    private setupBindings(): void {
        // callbacks that depend on `this`
        this.account.setOnSuccess(this.handleAccountSuccess.bind(this));
        this.voice.setOnCalibrationSuccess(() => {
            this.goToStep(OnboardingStep.Recovery);
        });
        this.recovery.setPendingTherapistProvider(this);
        this.recovery.setPendingPasswordProvider(this);

        // nothing else to wire at the root level any more
    }
}

Container.register(OnboardingState, () => {
    const logger = Container.get(AppLogger);
    const account = Container.get(AccountState);
    const profile = Container.get(ProfileState);
    const voice = Container.get(VoiceState);
    const recovery = Container.get(RecoveryKitStepState);
    const notificationPermission = Container.get(NotificationPermissionState);

    // sub‑states are already wired by the OnboardingState constructor
    return new OnboardingState(account, profile, voice, recovery, notificationPermission, logger);
});
