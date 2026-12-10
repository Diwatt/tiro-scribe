import { observer } from '@legendapp/state/react';
import React from 'react';
import { Container } from '@/Core/Container';
import { LlmRuntimeBenchState } from '../State/LlmRuntimeBenchState';
import { OnDeviceSpeechBenchState } from '../State/OnDeviceSpeechBenchState';
import { OnDeviceSpeechStreamBenchState } from '../State/OnDeviceSpeechStreamBenchState';
import { SpeakerCalibrationState } from '../State/SpeakerCalibrationState';
import { SpectrogramParityState } from '../State/SpectrogramParityState';
import { SyntheticMicrophoneState } from '../State/SyntheticMicrophoneState';
import { TwoVoiceDiarizationState } from '../State/TwoVoiceDiarizationState';
import { VadPitchSmokeState } from '../State/VadPitchSmokeState';
import { WhisperFreeDecodeState } from '../State/WhisperFreeDecodeState';
import { WhisperTeacherForcingState } from '../State/WhisperTeacherForcingState';
import { LlmRuntimeBenchCard } from './LlmRuntimeBenchCard';
import { OnDeviceSpeechBenchCard } from './OnDeviceSpeechBenchCard';
import { OnDeviceSpeechStreamCard } from './OnDeviceSpeechStreamCard';
import { SpeakerCalibrationCard } from './SpeakerCalibrationCard';
import { SpectrogramParityCard } from './SpectrogramParityCard';
import { SyntheticMicrophoneCard } from './SyntheticMicrophoneCard';
import { TwoVoiceDiarizationCard } from './TwoVoiceDiarizationCard';
import { VadPitchSmokeCard } from './VadPitchSmokeCard';
import { WhisperFreeDecodeCard } from './WhisperFreeDecodeCard';
import { WhisperTeacherForcingCard } from './WhisperTeacherForcingCard';

interface Props {
    readonly isSmokeAutorun: boolean;
}

export const BenchmarkTab = observer(function BenchmarkTab(props: Props): React.JSX.Element {
    const { isSmokeAutorun } = props;
    const vadPitchSmoke = Container.get(VadPitchSmokeState);
    const whisperTeacherForcing = Container.get(WhisperTeacherForcingState);
    const whisperFreeDecode = Container.get(WhisperFreeDecodeState);
    const twoVoiceDiarization = Container.get(TwoVoiceDiarizationState);
    const syntheticMicrophone = Container.get(SyntheticMicrophoneState);
    const onDeviceSpeech = Container.get(OnDeviceSpeechBenchState);
    const onDeviceSpeechStream = Container.get(OnDeviceSpeechStreamBenchState);
    const speakerCalibration = Container.get(SpeakerCalibrationState);
    const spectrogramParity = Container.get(SpectrogramParityState);
    const llmRuntime = Container.get(LlmRuntimeBenchState);

    const smokeSnapshot = vadPitchSmoke.state$.get();
    const teacherForcingSnapshot = whisperTeacherForcing.state$.get();
    const freeDecodeSnapshot = whisperFreeDecode.state$.get();
    const twoVoiceSnapshot = twoVoiceDiarization.state$.get();
    const calibrationSnapshot = speakerCalibration.state$.get();
    const paritySnapshot = spectrogramParity.state$.get();

    // Stable references: the autorun effects below depend on these callbacks.
    const runVadPitchSmoke = React.useCallback((): void => {
        vadPitchSmoke.runWithFormValues().catch(() => undefined);
    }, [vadPitchSmoke]);

    React.useEffect(() => {
        if (isSmokeAutorun && !vadPitchSmoke.isLoading()) {
            runVadPitchSmoke();
        }
    }, [isSmokeAutorun, runVadPitchSmoke, vadPitchSmoke]);

    return (
        <>
            <LlmRuntimeBenchCard
                error={llmRuntime.error.get()}
                isRunning={llmRuntime.isRunning.get()}
                localBundlePath={llmRuntime.localBundlePath.get()}
                outputsPath={llmRuntime.outputsPath.get()}
                report={llmRuntime.report.get()}
                status={llmRuntime.status.get()}
                onRefreshLocalBundle={() => llmRuntime.refreshLocalBundle()}
                onRun={() => {
                    llmRuntime.run().catch(() => undefined);
                }}
            />

            <SyntheticMicrophoneCard
                wavFileName={syntheticMicrophone.wavFileName.get()}
                isAccelerated={syntheticMicrophone.isAccelerated.get()}
                isArmed={syntheticMicrophone.isArmed.get()}
                armedSummary={syntheticMicrophone.armedSummary.get()}
                isLoading={syntheticMicrophone.isLoading.get()}
                error={syntheticMicrophone.error.get()}
                onWavFileNameChange={(input) => syntheticMicrophone.setWavFileName(input)}
                onAccelerationChange={(input) => syntheticMicrophone.setAccelerated(input)}
                onArm={() => {
                    syntheticMicrophone.installWithFormValues().catch(() => undefined);
                }}
                onDisarm={() => {
                    syntheticMicrophone.uninstall().catch(() => undefined);
                }}
            />

            <OnDeviceSpeechBenchCard
                wavFileName={onDeviceSpeech.wavFileName.get()}
                locale={onDeviceSpeech.locale.get()}
                isDictationEngine={onDeviceSpeech.isDictationEngine.get()}
                isNativeFileFeed={onDeviceSpeech.isNativeFileFeed.get()}
                isPacedRealTime={onDeviceSpeech.isPacedRealTime.get()}
                isSegmentedSession={onDeviceSpeech.isSegmentedSession.get()}
                isLoading={onDeviceSpeech.isLoading.get()}
                isRunning={onDeviceSpeech.isRunning.get()}
                latestHypothesis={onDeviceSpeech.latestHypothesis.get()}
                availability={onDeviceSpeech.availability.get()}
                report={onDeviceSpeech.report.get()}
                error={onDeviceSpeech.error.get()}
                onWavFileNameChange={(input) => onDeviceSpeech.setWavFileName(input)}
                onLocaleChange={(input) => onDeviceSpeech.setLocale(input)}
                onDictationEngineChange={(input) => onDeviceSpeech.setDictationEngine(input)}
                onNativeFileFeedChange={(input) => onDeviceSpeech.setNativeFileFeed(input)}
                onPacedRealTimeChange={(input) => onDeviceSpeech.setPacedRealTime(input)}
                onSegmentedSessionChange={(input) => onDeviceSpeech.setSegmentedSession(input)}
                onRefreshAvailability={() => {
                    onDeviceSpeech.refreshAvailability().catch(() => undefined);
                }}
                onInstallAssets={() => {
                    onDeviceSpeech.installAssets().catch(() => undefined);
                }}
                onRun={() => {
                    onDeviceSpeech.run().catch(() => undefined);
                }}
                onStop={() => {
                    onDeviceSpeech.stop().catch(() => undefined);
                }}
            />

            <OnDeviceSpeechStreamCard
                isRunning={onDeviceSpeechStream.isRunning.get()}
                report={onDeviceSpeechStream.report.get()}
                error={onDeviceSpeechStream.error.get()}
                onRunContinuous={() => {
                    onDeviceSpeechStream.runContinuous().catch(() => undefined);
                }}
                onRunWithGaps={() => {
                    onDeviceSpeechStream.runWithGaps().catch(() => undefined);
                }}
                onStop={() => {
                    onDeviceSpeechStream.stop().catch(() => undefined);
                }}
            />

            <WhisperTeacherForcingCard
                isLoading={teacherForcingSnapshot.isLoading}
                status={teacherForcingSnapshot.status}
                error={teacherForcingSnapshot.error}
                result={teacherForcingSnapshot.result}
                onRun={() => {
                    whisperTeacherForcing.runWithDefaultFiles();
                }}
            />

            <WhisperFreeDecodeCard
                isLoading={freeDecodeSnapshot.isLoading}
                status={freeDecodeSnapshot.status}
                error={freeDecodeSnapshot.error}
                result={freeDecodeSnapshot.result}
                onRun={() => {
                    whisperFreeDecode.runWithDefaultFiles();
                }}
            />

            <VadPitchSmokeCard
                voiceWavPath={vadPitchSmoke.voiceWavPath$.get()}
                isLoading={smokeSnapshot.isLoading}
                checks={smokeSnapshot.checks}
                verdict={smokeSnapshot.getVerdict()}
                error={smokeSnapshot.error}
                onWavPathChange={(path) => vadPitchSmoke.setVoiceWavPath(path)}
                onRun={runVadPitchSmoke}
            />

            <TwoVoiceDiarizationCard
                enrollmentWavFileName={twoVoiceDiarization.enrollmentWavFileName.get()}
                enrollmentFarWavFileName={twoVoiceDiarization.enrollmentFarWavFileName.get()}
                isTherapistReseedEnabled={twoVoiceDiarization.isTherapistReseedEnabled.get()}
                isLoading={twoVoiceSnapshot.isLoading}
                checks={twoVoiceSnapshot.checks}
                verdict={twoVoiceSnapshot.getVerdict()}
                error={twoVoiceSnapshot.error}
                onEnrollmentWavFileNameChange={(input) => twoVoiceDiarization.setEnrollmentWavFileName(input)}
                onEnrollmentFarWavFileNameChange={(input) => twoVoiceDiarization.setEnrollmentFarWavFileName(input)}
                onTherapistReseedChange={(input) => twoVoiceDiarization.setTherapistReseedEnabled(input)}
                purgeUuid={twoVoiceDiarization.purgeUuid.get()}
                purgeReport={twoVoiceDiarization.purgeReport.get()}
                onPurgeUuidChange={(input) => twoVoiceDiarization.setPurgeUuid(input)}
                onPurge={() => {
                    twoVoiceDiarization.purgeBenchEncounters().catch(() => undefined);
                }}
                onRun={() => {
                    twoVoiceDiarization.runWithFormValues().catch(() => undefined);
                }}
            />

            <SpeakerCalibrationCard
                therapistStartMs={speakerCalibration.therapistStartMs.get()}
                therapistEndMs={speakerCalibration.therapistEndMs.get()}
                patientStartMs={speakerCalibration.patientStartMs.get()}
                patientEndMs={speakerCalibration.patientEndMs.get()}
                isLoading={calibrationSnapshot.isLoading}
                checks={calibrationSnapshot.checks}
                verdict={calibrationSnapshot.getVerdict()}
                error={calibrationSnapshot.error}
                onTherapistStartChange={(input) => speakerCalibration.setTherapistStartMs(input)}
                onTherapistEndChange={(input) => speakerCalibration.setTherapistEndMs(input)}
                onPatientStartChange={(input) => speakerCalibration.setPatientStartMs(input)}
                onPatientEndChange={(input) => speakerCalibration.setPatientEndMs(input)}
                onRun={() => {
                    speakerCalibration.runWithFormValues().catch(() => undefined);
                }}
            />

            <SpectrogramParityCard
                isLoading={paritySnapshot.isLoading}
                checks={paritySnapshot.checks}
                verdict={paritySnapshot.getVerdict()}
                error={paritySnapshot.error}
                result={spectrogramParity.parityResult.get()}
                onRun={() => {
                    spectrogramParity.runWithDefaultFiles().catch(() => undefined);
                }}
            />
        </>
    );
});
