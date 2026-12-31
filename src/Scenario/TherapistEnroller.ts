import { Container } from '@/Core/Container';
import { ReferenceDistance, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import { TherapistRepository } from '@/Repository';
import { VoiceCalibrator } from '@/Service';
import { ScenarioException } from './Exception/ScenarioException';
import { PackLocation } from './PackLocation';
import { WavReader } from './WavReader';

/**
 * TherapistEnroller - enrolls the practitioner's voice reference from
 * the pack's short sample, so the speaker attribution names her as the
 * therapist (`T`). The onboarding far capture is dropped: it belongs to
 * another voice.
 */
export class TherapistEnroller {
    public constructor(
        private readonly therapistRepository: TherapistRepository,
        private readonly wavReader: WavReader,
        private readonly voiceCalibrator: VoiceCalibrator,
        private readonly packLocation: PackLocation,
    ) {}

    public async isEnrolled(): Promise<boolean> {
        const therapist = await this.therapistRepository.findCurrent();
        if (therapist === null) {
            return false;
        }

        return (
            therapist.getBiocode().length > 0 && SpeakerModelContract.isCompatible(therapist.getBiocodeModelVersion())
        );
    }

    public async enroll(sampleFile: string): Promise<void> {
        const therapist = await this.therapistRepository.findCurrent();
        if (therapist === null) {
            throw new ScenarioException(
                'No therapist on file: finish onboarding before loading a pack',
                'THERAPIST_MISSING',
            );
        }
        const samplePath = this.packLocation.getFilePath(sampleFile);
        const samples = await this.wavReader.readPcmSamples(samplePath);
        const biocode = await this.voiceCalibrator.generateBiocode(samples, ReferenceDistance.Close);
        therapist.setBiocode(biocode.getVector());
        therapist.setBiocodeModelVersion(SpeakerModelContract.MODEL_VERSION);
        therapist.setFarVector([]);
        await this.therapistRepository.persist(therapist);
    }
}

Container.register(
    TherapistEnroller,
    () =>
        new TherapistEnroller(
            Container.get(TherapistRepository),
            Container.get(WavReader),
            Container.get(VoiceCalibrator),
            Container.get(PackLocation),
        ),
);
