import { Check } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';

interface Props {
    aspects: readonly VoiceAspect[];
}

/** The aspects of the voice that stay within the patient's habit, ticked, without figures. */
export function VoiceUsualList({ aspects }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.card}>
            {aspects.map((aspect, index) => (
                <View key={aspect} style={[STYLES.row, index > 0 && STYLES.divided]}>
                    <Check size={18} color={PaperInk.PROGRESS_INK} strokeWidth={2.6} />
                    <Text style={STYLES.label}>{VoiceWording.getAspectName(LL, aspect)}</Text>
                </View>
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    divided: { borderTopWidth: 1, borderTopColor: PaperInk.LINE },
    label: { flex: 1, fontSize: 15, color: PaperInk.TEXT },
    row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
});
