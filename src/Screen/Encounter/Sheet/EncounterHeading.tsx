import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tag, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { PatientColor } from '@/theme/PatientColor';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    patientName: string;
    patientKey: string;
    patientInitial: string;
    title: string;
    duration: string;
    rank: string | null;
    deviceTag: string;
    recoveryNotice?: string | null;
}

/** The encounter sheet heading: subject chip and rank, date title, duration with the device tag, recovery notice. */
export function EncounterHeading(props: Props): React.JSX.Element {
    const patientColor = PatientColor.of(props.patientKey);

    return (
        <View style={STYLES.heading}>
            <View style={STYLES.tags}>
                <View style={[STYLES.subject, { backgroundColor: patientColor.background }]}>
                    <Text style={[STYLES.patientAvatar, { backgroundColor: patientColor.foreground }]}>
                        {props.patientInitial}
                    </Text>
                    <Text style={[STYLES.patientName, { color: patientColor.foreground }]}>
                        {props.patientName}
                    </Text>
                </View>
                {props.rank ? <Text style={TypeScale.CAPTION}>{props.rank}</Text> : null}
            </View>
            <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                {props.title}
            </Text>
            <View style={STYLES.meta}>
                <Text style={TypeScale.CAPTION}>{`${props.duration} ·`}</Text>
                <Tag label={props.deviceTag} tone={Tone.Privacy} />
            </View>
            {props.recoveryNotice != null ? <Text style={TypeScale.CAPTION}>{props.recoveryNotice}</Text> : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    heading: { gap: 5, paddingHorizontal: 4 },
    meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    subject: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 3,
        paddingLeft: 3,
        paddingRight: 10,
        borderRadius: 14,
    },
    patientAvatar: {
        width: 22,
        height: 22,
        borderRadius: 11,
        overflow: 'hidden',
        fontSize: 11,
        fontWeight: '700',
        lineHeight: 22,
        textAlign: 'center',
        color: PaperInk.WHITE,
    },
    patientName: { fontSize: 13, fontWeight: '700' },
    tags: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontWeight: '800' },
});
