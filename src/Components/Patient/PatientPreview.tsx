import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Tag, Text } from '@/Components/Primitive';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { PatientColor } from '@/theme/PatientColor';
import { Tone } from '@/theme/Tone';

interface Props {
    patientId: string;
    patientInitial: string;
    name: string;
    lastSeen: string;
    meta: string;
    statusLabel: string | null;
    statusTone?: Tone;
    onPress?: (id: string) => void;
}

/** One patient row: avatar, pseudonym, last encounter and status badge. */
export function PatientPreview({
    patientId,
    patientInitial,
    name,
    lastSeen,
    meta,
    statusLabel,
    statusTone = Tone.Accent,
    onPress,
}: Props): React.JSX.Element {
    return (
        <Pressable
            onPress={() => onPress?.(patientId)}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            <Text style={[STYLES.avatar, PatientColor.of(patientId).getAvatarStyle()]}>{patientInitial}</Text>
            <View style={STYLES.texts}>
                <View style={STYLES.head}>
                    <Text style={STYLES.name} numberOfLines={1}>
                        {name}
                    </Text>
                    <Text style={STYLES.muted}>{lastSeen}</Text>
                </View>
                <Text style={STYLES.muted}>{meta}</Text>
                {statusLabel === null ? null : (
                    <View style={STYLES.status}>
                        <Tag label={statusLabel} tone={statusTone} />
                    </View>
                )}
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
        fontSize: 13,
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
