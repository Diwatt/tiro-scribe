import type React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Speaker } from '@/Entity';
import { PaperInk } from '@/theme/PaperInk';
import { PatientColor } from '@/theme/PatientColor';
import { Text } from '../Primitive/Text';

interface Props {
    speaker: Speaker;
    speakerLabel: string;
    speakerInitial: string;
    text: string;
    content?: ReactNode;
    headerAccessory?: ReactNode;
    time?: string;
    isFirstOfGroup?: boolean;
    isLastOfGroup?: boolean;
    /** Keeps the subject's own color; neutral without it. */
    patientKey?: string;
}

/**
 * One transcript turn, read like a document rather than a messenger: a header line (initial badge,
 * speaker, time) then the text underneath. Both voices read on the left; the color tells them apart.
 */
export function TranscriptTurn({
    speaker,
    speakerLabel,
    speakerInitial,
    text,
    content,
    headerAccessory,
    time,
    isFirstOfGroup = true,
    isLastOfGroup = true,
    patientKey,
}: Props): React.JSX.Element {
    const isTherapist = speaker === Speaker.Therapist;
    const patientStyle = patientKey === undefined ? null : PatientColor.of(patientKey).getAvatarStyle();

    return (
        <View style={[STYLES.turn, isLastOfGroup && STYLES.groupEnd]}>
            {isFirstOfGroup ? (
                <View style={STYLES.header}>
                    <Text style={[STYLES.badge, isTherapist ? STYLES.therapistBadge : (patientStyle ?? STYLES.patientBadge)]}>
                        {speakerInitial}
                    </Text>
                    <Text
                        style={[
                            STYLES.speaker,
                            isTherapist ? STYLES.therapistSpeaker : { color: patientStyle?.color ?? PaperInk.TEXT },
                        ]}
                    >{speakerLabel}</Text>
                    {time ? <Text style={STYLES.time}>{time}</Text> : null}
                    {headerAccessory}
                </View>
            ) : null}
            <Text style={STYLES.text} accessibilityLabel={text}>
                {content ?? text}
            </Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    badge: {
        width: 28,
        height: 28,
        borderRadius: 14,
        overflow: 'hidden',
        textAlign: 'center',
        lineHeight: 28,
        fontSize: 13,
        fontWeight: '700',
    },
    turn: { gap: 6, marginBottom: 6, paddingRight: 32 },
    groupEnd: { marginBottom: 18 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    speaker: { fontSize: 13, fontWeight: '700', color: PaperInk.TEXT },
    patientBadge: { backgroundColor: PaperInk.CHIP, color: PaperInk.INK },
    text: { fontSize: 16, lineHeight: 26, color: PaperInk.TEXT_READING, textAlign: 'left' },
    therapistBadge: { backgroundColor: PaperInk.YOU_SOFT, color: PaperInk.YOU_INK },
    therapistSpeaker: { color: PaperInk.YOU_INK },
    time: { fontSize: 12, color: PaperInk.TEXT_SOFT, fontVariant: ['tabular-nums'] },
});
