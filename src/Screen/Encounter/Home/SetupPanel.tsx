import { TriangleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { IconTile, Panel, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';

interface Props {
    isSetupNeeded?: boolean;
    onSetup?: () => void;
}

/** The setup-required prompt, above the record hero. */
export function SetupPanel({ isSetupNeeded, onSetup }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();

    if (isSetupNeeded !== true) {
        return null;
    }

    return (
        <Panel>
            <View style={STYLES.setup}>
                <IconTile icon={TriangleAlert} tone={Tone.Ochre} size={40} />
                <View style={STYLES.texts}>
                    <Text style={STYLES.strong}>{LL.homeScreen.setupTitle()}</Text>
                    <Text style={STYLES.muted}>{LL.homeScreen.setupBody()}</Text>
                </View>
                <Text style={STYLES.link} onPress={onSetup} accessibilityRole="button">
                    {LL.homeScreen.setupAction()}
                </Text>
            </View>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    link: { fontSize: 15, fontWeight: '600', color: PaperInk.ACCENT },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    setup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    strong: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    texts: { flex: 1, gap: 4 },
});
