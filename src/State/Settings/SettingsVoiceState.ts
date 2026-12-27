import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity';
import { TherapistRepository } from '@/Repository';
import { VoiceState } from '../Onboarding/VoiceState';

/**
 * SettingsVoiceState - the recalibration flow of the settings page: drives the
 * shared VoiceState against the persisted therapist row and persists the
 * recalibrated row right away (onboarding commits its own row at end of flow).
 */
export class SettingsVoiceState {
    private target: Therapist | null = null;

    public constructor(
        private readonly voiceState: VoiceState,
        private readonly therapistRepository: TherapistRepository,
    ) {}

    /** Focus preparation: permission check, the current row as the calibration
     * target, speaker model warm-up. */
    public async prepare(): Promise<void> {
        await this.voiceState.checkPermission();
        this.target = await this.therapistRepository.findCurrent();
        this.voiceState.ensureSpeakerModel().catch(() => {
            // the voice state surfaces the download failure on the global activity bar
        });
    }

    /** Calibrates the close capture, then persists the recalibrated row once
     * both distances are done; a failed calibration is surfaced on the voice
     * state error and never persisted. */
    public async recalibrate(): Promise<void> {
        await this.voiceState.calibrateVoice(this.target);
        await this.persistWhenCalibrated();
    }

    /** The second tap of the recalibration flow: the far capture, then persist. */
    public async captureFarVoice(): Promise<void> {
        await this.voiceState.captureFarVoice(this.target);
        await this.persistWhenCalibrated();
    }

    private async persistWhenCalibrated(): Promise<void> {
        if (!this.voiceState.isCalibrated.get() || this.target === null) {
            return;
        }
        await this.therapistRepository.persist(this.target);
    }
}

Container.register(
    SettingsVoiceState,
    () => new SettingsVoiceState(Container.get(VoiceState), Container.get(TherapistRepository)),
);
