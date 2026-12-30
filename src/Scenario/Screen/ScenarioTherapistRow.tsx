import type React from 'react';
import { StyleSheet } from 'react-native';
import { ButtonKind, Panel, PillButton, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { ScenarioTherapistView } from '@/ViewModel/Scenario/Value/ScenarioTherapistView';

interface Props {
    reading: ScenarioTherapistView;
    isDisabled?: boolean;
    onEnroll?: () => void;
}

/** Practitioner enrollment line of the pack: the state, and the enroll action while no voice reference exists. */
export function ScenarioTherapistRow({ reading, isDisabled = false, onEnroll }: Props): React.JSX.Element {
    return (
        <Panel isTonal style={STYLES.panel}>
            <Text style={STYLES.label}>{reading.label}</Text>
            {reading.actionLabel === null ? null : (
                <PillButton
                    label={reading.actionLabel}
                    kind={ButtonKind.Outline}
                    isCompact
                    isDisabled={isDisabled}
                    onPress={onEnroll}
                />
            )}
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    label: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
    panel: { borderRadius: 18, gap: 10 },
});
