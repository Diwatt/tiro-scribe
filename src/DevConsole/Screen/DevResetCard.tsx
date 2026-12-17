import { observer } from '@legendapp/state/react';
import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { DevResetState } from '../State/DevResetState';
import { DevResetPhase } from '../Value/DevResetSnapshot';

interface Props {
    onResetDone: () => void;
}

export const DevResetCard = observer(function DevResetCard(props: Props): React.JSX.Element {
    const devReset = Container.get(DevResetState);
    const state = devReset.state$.get();

    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Reset</Text>
            <Text style={STYLES.detail}>
                Wipes the local database, its keyfile and the generated audio files, then restarts at the gate.
                Fixture .wav files are kept.
            </Text>
            {state.phase === DevResetPhase.Idle && (
                <PillButton
                    label="Reset…"
                    kind={ButtonKind.Primary}
                    onPress={() => devReset.requestReset()}
                    isCompact
                />
            )}
            {state.phase === DevResetPhase.Confirming && (
                <>
                    <Text style={STYLES.warning}>
                        This deletes every encounter and the vault on this device. Are you sure?
                    </Text>
                    <View style={STYLES.actions}>
                        <PillButton
                            label="Confirm wipe"
                            kind={ButtonKind.Primary}
                            onPress={() => {
                                devReset.confirmReset(props.onResetDone).catch(() => undefined);
                            }}
                            isCompact
                        />
                        <PillButton
                            label="Cancel"
                            kind={ButtonKind.Outline}
                            onPress={() => devReset.cancelReset()}
                            isCompact
                        />
                    </View>
                </>
            )}
            {state.phase === DevResetPhase.Running && (
                <PillButton label="Resetting…" kind={ButtonKind.Primary} isLoading isCompact />
            )}
            {state.phase === DevResetPhase.Failed && state.error != null && (
                <>
                    <Notice text={state.error} icon={CircleAlert} tone={Tone.Danger} />
                    <PillButton label="Dismiss" kind={ButtonKind.Outline} onPress={() => devReset.cancelReset()} isCompact />
                </>
            )}
        </Panel>
    );
});

const STYLES = StyleSheet.create({
    actions: {
        flexDirection: 'row',
        gap: 8,
    },
    detail: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT_SOFT,
    },
    warning: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.DANGER,
    },
});
