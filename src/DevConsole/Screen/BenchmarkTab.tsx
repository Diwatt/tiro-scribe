import { observer } from '@legendapp/state/react';
import React from 'react';
import { Container } from '@/Core/Container';
import { AsrBenchmarkState } from '../State/AsrBenchmarkState';
import { SpectrogramBenchmarkState } from '../State/SpectrogramBenchmarkState';
import { SpectrogramParityState } from '../State/SpectrogramParityState';
import { VadPitchSmokeState } from '../State/VadPitchSmokeState';
import { WhisperFreeDecodeState } from '../State/WhisperFreeDecodeState';
import { WhisperTeacherForcingState } from '../State/WhisperTeacherForcingState';
import { AsrBenchmarkCard } from './AsrBenchmarkCard';
import { SpectrogramBenchmarkCard } from './SpectrogramBenchmarkCard';
import { SpectrogramParityCard } from './SpectrogramParityCard';
import { VadPitchSmokeCard } from './VadPitchSmokeCard';
import { WhisperFreeDecodeCard } from './WhisperFreeDecodeCard';
import { WhisperTeacherForcingCard } from './WhisperTeacherForcingCard';

interface Props {
    readonly isAsrAutorun: boolean;
    readonly isSmokeAutorun: boolean;
}

export const BenchmarkTab = observer(function BenchmarkTab(props: Props): React.JSX.Element {
    const { isAsrAutorun, isSmokeAutorun } = props;
    const asrBenchmark = Container.get(AsrBenchmarkState);
    const vadPitchSmoke = Container.get(VadPitchSmokeState);
    const whisperTeacherForcing = Container.get(WhisperTeacherForcingState);
    const whisperFreeDecode = Container.get(WhisperFreeDecodeState);
    const spectrogramBenchmark = Container.get(SpectrogramBenchmarkState);
    const spectrogramParity = Container.get(SpectrogramParityState);

    const asrSnapshot = asrBenchmark.state$.get();
    const smokeSnapshot = vadPitchSmoke.state$.get();
    const teacherForcingSnapshot = whisperTeacherForcing.state$.get();
    const freeDecodeSnapshot = whisperFreeDecode.state$.get();
    const spectrogramSnapshot = spectrogramBenchmark.state$.get();
    const paritySnapshot = spectrogramParity.state$.get();

    // Stable references: the autorun effects below depend on these callbacks.
    const runAsrBenchmark = React.useCallback((): void => {
        asrBenchmark.runWithFormValues().catch(() => undefined);
    }, [asrBenchmark]);

    const runVadPitchSmoke = React.useCallback((): void => {
        vadPitchSmoke.runWithFormValues().catch(() => undefined);
    }, [vadPitchSmoke]);

    React.useEffect(() => {
        if (isSmokeAutorun && !vadPitchSmoke.isLoading()) {
            runVadPitchSmoke();
        }
    }, [isSmokeAutorun, runVadPitchSmoke, vadPitchSmoke]);

    React.useEffect(() => {
        if (isAsrAutorun && !asrBenchmark.isLoading()) {
            runAsrBenchmark();
        }
    }, [isAsrAutorun, runAsrBenchmark, asrBenchmark]);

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

            <AsrBenchmarkCard
                wavPath={asrBenchmark.wavPath$.get()}
                languageTag={asrBenchmark.languageTag$.get()}
                isLoading={asrSnapshot.isLoading}
                error={asrSnapshot.error}
                result={asrSnapshot.result}
                onWavPathChange={(path) => asrBenchmark.setWavPath(path)}
                onLanguageTagChange={(languageTag) => asrBenchmark.setLanguageTag(languageTag)}
                onRun={runAsrBenchmark}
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

            <SpectrogramBenchmarkCard
                isLoading={spectrogramSnapshot.isLoading}
                results={spectrogramSnapshot.results}
                error={spectrogramSnapshot.error}
                onRun={() => {
                    spectrogramBenchmark.run().catch(() => undefined);
                }}
            />

            <SpectrogramParityCard
                wavPath={spectrogramParity.wavPath$.get()}
                filtersPath={spectrogramParity.filtersPath$.get()}
                isLoading={paritySnapshot.isLoading}
                result={paritySnapshot.result}
                error={paritySnapshot.error}
                onWavPathChange={(path) => spectrogramParity.setWavPath(path)}
                onFiltersPathChange={(path) => spectrogramParity.setFiltersPath(path)}
                onRun={() => {
                    spectrogramParity.run().catch(() => undefined);
                }}
            />
        </>
    );
});
