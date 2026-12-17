import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { SyntheticMicrophoneState } from './SyntheticMicrophoneState';
import { DevSetupSnapshot, DevTherapistEnrollmentStatus } from '../Value/DevSetupSnapshot';

/** ViewModel of the Setup banner: who is enrolled, what the base holds, and whether the synthetic mic feeds runs. */
export class DevSetupState {
    public readonly state$ = observable(new DevSetupSnapshot());

    public constructor(
        private readonly therapistRepository: TherapistRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly syntheticMicrophone: SyntheticMicrophoneState,
        private readonly logger: AppLogger,
    ) {}

    public async load(): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            const encounters = await this.encounterRepository.listAll();
            this.state$.assign({
                therapistStatus: DevSetupState.getTherapistStatusOf(therapist?.getBiocode() ?? [], therapist?.getFarVector() ?? []),
                nbEncounters: encounters.length,
                syntheticSummary: this.syntheticMicrophone.isArmed.get() ? this.syntheticMicrophone.armedSummary.get() : null,
                error: null,
            });
        } catch (error) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[DevSetupState] status load failed', { message });
            this.state$.assign({ error: message });
        }
    }

    private static getTherapistStatusOf(biocode: readonly number[], farVector: readonly number[]): DevTherapistEnrollmentStatus {
        if (biocode.length === 0) {
            return DevTherapistEnrollmentStatus.Absent;
        }

        return farVector.length > 0 ? DevTherapistEnrollmentStatus.CloseFar : DevTherapistEnrollmentStatus.Close;
    }
}

Container.register(
    DevSetupState,
    () =>
        new DevSetupState(
            Container.get(TherapistRepository),
            Container.get(EncounterRepository),
            Container.get(SyntheticMicrophoneState),
            Container.get(AppLogger),
        ),
);
