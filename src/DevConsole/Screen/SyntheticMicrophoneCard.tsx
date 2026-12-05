import { CircleAlert, Mic, MicOff } from 'lucide-react-native';
import type React from 'react';
import { ButtonKind, Notice, Panel, PillButton, SwitchRow, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { DevConsoleField } from './DevConsoleField';

interface Props {
    readonly wavFileName: string;
    readonly isAccelerated: boolean;
    readonly isArmed: boolean;
    readonly armedSummary: string | null;
    readonly isLoading: boolean;
    readonly error: string | null;
    readonly onWavFileNameChange: (input: string) => void;
    readonly onAccelerationChange: (input: boolean) => void;
    readonly onArm: () => void;
    readonly onDisarm: () => void;
}

export const SyntheticMicrophoneCard = ({
    wavFileName,
    isAccelerated,
    isArmed,
    armedSummary,
    isLoading,
    error,
    onWavFileNameChange,
    onAccelerationChange,
    onArm,
    onDisarm,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Synthetic microphone</Text>
            <Text style={TypeScale.CAPTION}>
                Arms the dev-only synthetic microphone: a recording started from the home screen then consumes the
                fixture as if it were the mic (x1 real time for the live-pipeline bench, x10 for accelerated runs).
                Purge the encounter of a manual run through the Two-voice card. The native gate refuses release builds.
            </Text>
            <DevConsoleField
                label="Wav file name (device Documents)"
                value={wavFileName}
                onChangeText={onWavFileNameChange}
            />
            <SwitchRow
                title="Accelerated x10"
                detail="When off, the fixture replays in real time (x1)"
                isOn={isAccelerated}
                onChange={onAccelerationChange}
            />
            <PillButton
                kind={ButtonKind.Primary}
                label="Arm synthetic microphone"
                onPress={onArm}
                icon={Mic}
                isLoading={isLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Restore real microphone"
                onPress={onDisarm}
                icon={MicOff}
                isLoading={isLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            {isArmed && armedSummary != null && <Text style={TypeScale.CAPTION}>{`Armed: ${armedSummary}`}</Text>}
            {!isArmed && !isLoading && <Text style={TypeScale.CAPTION}>Real microphone</Text>}
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};
