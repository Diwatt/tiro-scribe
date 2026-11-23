import { observer } from '@legendapp/state/react';
import React from 'react';
import { Container } from '@/Core/Container';
import { VadPitchSmokeState } from '../State/VadPitchSmokeState';
import { WhisperFreeDecodeState } from '../State/WhisperFreeDecodeState';
import { WhisperTeacherForcingState } from '../State/WhisperTeacherForcingState';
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

    const smokeSnapshot = vadPitchSmoke.state$.get();
    const teacherForcingSnapshot = whisperTeacherForcing.state$.get();
    const freeDecodeSnapshot = whisperFreeDecode.state$.get();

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
        </>
    );
});
