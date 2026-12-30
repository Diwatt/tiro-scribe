import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Tag, Text } from '@/Components/Primitives';
import type { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';

interface Props {
    patient: PatientSummary;
    onPress?: (id: string) => void;
}

/** One patient row: avatar, pseudonym, last encounter and status badge. */
export function PatientRow({ patient, onPress }: Props): React.JSX.Element {
    return (
        <Pressable
            onPress={() => onPress?.(patient.id)}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            <Text style={[STYLES.avatar, SubjectColor.of(patient.id).getAvatarStyle()]}>{patient.patientInitial}</Text>
            <View style={STYLES.texts}>
                <View style={STYLES.head}>
                    <Text style={STYLES.name} numberOfLines={1}>
                        {patient.name}
                    </Text>
                    <Text style={STYLES.muted}>{patient.lastSeen}</Text>
                </View>
                <Text style={STYLES.muted}>{patient.meta}</Text>
                {patient.hasStatus() ? (
                    <View style={STYLES.status}>
                        <Tag
                            label={patient.statusLabel}
                            tone={patient.status === PatientStatus.NewVoice ? Tone.Ochre : Tone.Accent}
                        />
                    </View>
                ) : null}
            </View>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 42,
        height: 42,
        borderRadius: 21,
        overflow: 'hidden',
        fontSize: 16,
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 42,
    },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    muted: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    name: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: Metric.GUTTER, paddingVertical: 12 },
    status: { marginTop: 2 },
    texts: { flex: 1, minWidth: 0, gap: 3 },
});
