import { observer } from '@legendapp/state/react';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { VoicePageScreen } from '@/Screen/Setting/VoicePageScreen';
import { VoiceState } from '@/State/Onboarding/VoiceState';

/** Settings voice route: drives the shared VoiceState against the persisted
 * therapist - the onboarding calibration sequence with repository persistence. */
export const SettingsVoiceRoute = observer(function SettingsVoiceRoute(): React.JSX.Element {
    const router = useRouter();
    const voice = Container.get(VoiceState);
    const therapistRepository = Container.get(TherapistRepository);
    const status = voice.getCalibrationStatus();

    useFocusEffect(
        useCallback(() => {
            let target: Therapist | null = null;
            void (async () => {
                await voice.checkPermission();
                target = (await therapistRepository.findCurrent()) ?? null;
                voice.setPendingTherapistProvider({ getPendingTherapist: () => target });
                voice.setCalibrationPersistence(async (therapist) => {
                    await therapistRepository.persist(therapist);
                });
                voice.ensureSpeakerModel().catch(() => {
                    // the state surfaces the download failure on the global activity bar
                });
            })();

            // onboarding owns its own provider and persistence: leave the seams clean
            return () => {
                voice.setCalibrationPersistence(null);
            };
        }, [voice, therapistRepository]),
    );

    return (
        <VoicePageScreen
            status={status}
            speakerModelProgress={voice.speakerModelProgress.get()}
            isDone={voice.isCalibrated.get()}
            error={voice.error.get()}
            onStart={() => {
                void voice.calibrateVoice();
            }}
            onGrantPermission={() => {
                void voice.requestPermission();
            }}
            onBack={() => router.back()}
        />
    );
});

export default SettingsVoiceRoute;
