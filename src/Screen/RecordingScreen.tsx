import { observer, useSelector } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RecorderState } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';
import { useAudioRecording } from '@/State';
import { HomeState } from '@/State/Home/HomeState';
import { VoiceLevelFormatter } from '@/ViewData';
import { AutoStartDecision } from './Encounter/Recording/AutoStartDecision';
import { RecordingStage } from './Encounter/Recording/RecordingStage';

export const RecordingScreen = observer((): React.JSX.Element => {
    const { LL, locale } = useLocalization();
    const { autoStart: autoStartParam, patientId: patientIdParam } = useLocalSearchParams<{
        autoStart?: string;
        patientId?: string;
    }>();
    const autoStart = autoStartParam === 'true';
    const patientId = typeof patientIdParam === 'string' && patientIdParam.length > 0 ? patientIdParam : undefined;
    const audioRecording = useAudioRecording();
    const homeState = Container.get(HomeState);
    const voiceLevelFormatter = Container.get(VoiceLevelFormatter);
    const logger = Container.get(AppLogger);
    const [startedAt] = useState(() => new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }));
    const autoStartDecision = useRef(new AutoStartDecision());
    const isRecording = useSelector(() => audioRecording.state.get() === RecorderState.Recording);
    const isPaused = useSelector(() => audioRecording.isPaused.get());
    const isPermissionDenied = useSelector(() => audioRecording.isPermissionDenied.get());
    const formattedDuration = useSelector(() => audioRecording.formattedDuration$.get());
    const voiceLevel = voiceLevelFormatter.getReadingOf(audioRecording.voiceLevel.get());
    const isRecordingBlocked = homeState.isRecordingBlocked();

    useEffect(() => {
        if (isRecordingBlocked) {
            logger.warn('[RecordingScreen] recording blocked: models are not installed');
            Container.get(AppRouter).replace(HomeState.MODELS_PATH);

            return;
        }
        if (!autoStartDecision.current.shouldStart(autoStart, isRecording, isPaused)) {
            return;
        }
        logger.debug('[RecordingScreen] Auto-starting recording');
        void audioRecording.start(patientId);
    }, [autoStart, audioRecording, isRecording, isPaused, isRecordingBlocked, logger, patientId]);

    // A system-gesture dismissal bypasses the SlideToConfirm stop: close any session left open
    // (stop() is idempotent, so the normal stop path stays a no-op here).
    useFocusEffect(
        useCallback(() => {
            return () => {
                if (audioRecording.isSessionOpen$.get()) {
                    logger.debug('[RecordingScreen] Screen dismissed with an open session, stopping the capture');
                    void audioRecording.stop();
                }
            };
        }, [audioRecording, logger]),
    );

    const handleTogglePause = async (): Promise<void> => {
        if (isPaused) {
            await audioRecording.resume();
            return;
        }
        if (isRecording) {
            await audioRecording.pause();
        }
    };

    const handleStop = async (): Promise<void> => {
        const duration = formattedDuration;
        const endedAt = new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
        await audioRecording.stop();
        Container.get(AppRouter).replace(
            `/main/encounter-saved?duration=${encodeURIComponent(duration)}&range=${encodeURIComponent(`${startedAt} → ${endedAt}`)}`,
        );
    };

    return (
        <RecordingStage
            elapsed={formattedDuration}
            startedAt={startedAt}
            isPaused={isPaused}
            voiceLevel={voiceLevel}
            voiceMotion={audioRecording.voiceMotion}
            error={isPermissionDenied ? LL.recording.permissionDenied() : null}
            onTogglePause={handleTogglePause}
            onOpenSettings={() => void Container.get(DeviceSettingsOpener).open()}
            onStop={handleStop}
        />
    );
});
