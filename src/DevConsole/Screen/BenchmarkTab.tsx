import { observer } from '@legendapp/state/react';
import React from 'react';
import { Container } from '@/Core/Container';
import { LlmRuntimeBenchState } from '../State/LlmRuntimeBenchState';
import { SyntheticMicrophoneState } from '../State/SyntheticMicrophoneState';
import { TwoVoiceDiarizationState } from '../State/TwoVoiceDiarizationState';
import { VadPitchSmokeState } from '../State/VadPitchSmokeState';
import { WhisperFreeDecodeState } from '../State/WhisperFreeDecodeState';
import { LlmRuntimeBenchCard } from './LlmRuntimeBenchCard';
import { SyntheticMicrophoneCard } from './SyntheticMicrophoneCard';
import { TwoVoiceDiarizationCard } from './TwoVoiceDiarizationCard';
import { VadPitchSmokeCard } from './VadPitchSmokeCard';
import { WhisperFreeDecodeCard } from './WhisperFreeDecodeCard';

interface Props {
    readonly isSmokeAutorun: boolean;
}

export const BenchmarkTab = observer(function BenchmarkTab(props: Props): React.JSX.Element {
    const { isSmokeAutorun } = props;
    const vadPitchSmoke = Container.get(VadPitchSmokeState);
    const whisperFreeDecode = Container.get(WhisperFreeDecodeState);
    const twoVoiceDiarization = Container.get(TwoVoiceDiarizationState);
    const syntheticMicrophone = Container.get(SyntheticMicrophoneState);
    const llmRuntime = Container.get(LlmRuntimeBenchState);

    const smokeSnapshot = vadPitchSmoke.state$.get();
    const freeDecodeSnapshot = whisperFreeDecode.state$.get();
    const twoVoiceSnapshot = twoVoiceDiarization.state$.get();
    const calibrationSnapshot = twoVoiceDiarization.calibrationState$.get();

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
                calibrationTherapistStartMs={twoVoiceDiarization.therapistStartMs.get()}
                calibrationTherapistEndMs={twoVoiceDiarization.therapistEndMs.get()}
                calibrationPatientStartMs={twoVoiceDiarization.patientStartMs.get()}
                calibrationPatientEndMs={twoVoiceDiarization.patientEndMs.get()}
                calibrationIsLoading={calibrationSnapshot.isLoading}
                calibrationChecks={calibrationSnapshot.checks}
                calibrationVerdict={calibrationSnapshot.getVerdict()}
                calibrationError={calibrationSnapshot.error}
                onCalibrationTherapistStartChange={(input) => twoVoiceDiarization.setTherapistStartMs(input)}
                onCalibrationTherapistEndChange={(input) => twoVoiceDiarization.setTherapistEndMs(input)}
                onCalibrationPatientStartChange={(input) => twoVoiceDiarization.setPatientStartMs(input)}
                onCalibrationPatientEndChange={(input) => twoVoiceDiarization.setPatientEndMs(input)}
                onRunCalibration={() => {
                    twoVoiceDiarization.runCalibrationWithFormValues().catch(() => undefined);
                }}
            />
        </>
    );
});
