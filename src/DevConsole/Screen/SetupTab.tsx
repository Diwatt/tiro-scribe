import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { DevSetupState } from '../State/DevSetupState';
import { SyntheticMicrophoneState } from '../State/SyntheticMicrophoneState';
import { TuningConsoleState } from '../State/TuningConsoleState';
import { DevResetCard } from './DevResetCard';
import { EnrollmentTab } from './EnrollmentTab';
import { IngestTab } from './IngestTab';
import { SyntheticMicrophoneCard } from './SyntheticMicrophoneCard';
import { TuningThrottleCard } from './TuningThrottleCard';

interface Props {
    onResetDone: () => void;
}

/** Setup tab: what a run needs before it starts - an enrolled therapist, a feedable microphone, seedable fixtures. */
export const SetupTab = observer(function SetupTab(props: Props): React.JSX.Element {
    const devSetup = Container.get(DevSetupState);
    const syntheticMicrophone = Container.get(SyntheticMicrophoneState);
    const tuningConsole = Container.get(TuningConsoleState);
    const state = devSetup.state$.get();

    useEffect(() => {
        devSetup.load().catch(() => undefined);
        tuningConsole.load().catch(() => undefined);
    }, [devSetup, tuningConsole]);

    return (
        <View style={STYLES.tab}>
            <Panel>
                <Text style={TypeScale.HEADLINE}>Status</Text>
                <Text style={STYLES.detail}>Therapist: {state.therapistStatus}</Text>
                <Text style={STYLES.detail}>Encounters: {state.nbEncounters}</Text>
                <Text style={STYLES.detail}>
                    Synthetic microphone: {state.syntheticSummary ?? 'disarmed'}
                </Text>
                {state.error != null && <Text style={STYLES.error}>{state.error}</Text>}
                <PillButton
                    label="Refresh"
                    kind={ButtonKind.Outline}
                    onPress={() => {
                        devSetup.load().catch(() => undefined);
                    }}
                    isCompact
                />
            </Panel>
            <EnrollmentTab />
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
            <TuningThrottleCard
                chargingSummary={tuningConsole.chargingSummary.get()}
                batterySummary={tuningConsole.batterySummary.get()}
                baselineSummary={tuningConsole.baselineSummary.get()}
                logSizeSummary={tuningConsole.logSizeSummary.get()}
                isLoading={tuningConsole.isLoading.get()}
                error={tuningConsole.error.get()}
                onExport={() => {
                    tuningConsole.exportLogs().catch(() => undefined);
                }}
                onReset={() => {
                    tuningConsole.resetData().catch(() => undefined);
                }}
            />
            <IngestTab />
            <DevResetCard onResetDone={props.onResetDone} />
        </View>
    );
});

const STYLES = StyleSheet.create({
    detail: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT_SOFT,
    },
    error: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.DANGER,
    },
    tab: {
        gap: 20,
    },
});
