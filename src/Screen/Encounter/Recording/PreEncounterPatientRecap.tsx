import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import type { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';

interface Props {
    patient: PatientSummary;
    lastSummary?: string;
    onChangePatient?: () => void;
}

/** The chosen subject card: avatar, name, last seen, change link and last summary line. */
export function PreEncounterPatientRecap(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const avatarStyle = SubjectColor.of(props.patient.id).getAvatarStyle();

    return (
        <View style={STYLES.recap}>
            <View style={STYLES.patientRow}>
                <Text style={[STYLES.avatar, avatarStyle]}>{props.patient.patientInitial}</Text>
                <View style={STYLES.flex}>
                    <Text style={STYLES.patientName}>{props.patient.name}</Text>
                    <Text style={STYLES.caption}>{props.patient.lastSeen}</Text>
                </View>
                <Text style={STYLES.link} onPress={props.onChangePatient} accessibilityRole="button">
                    {LL.preEncounter.change()}
                </Text>
            </View>
            {props.lastSummary ? (
                <>
                    <View style={STYLES.divider} />
                    <Text style={STYLES.summary} numberOfLines={3}>
                        <Text style={STYLES.strong}>{LL.preEncounter.lastTime()} </Text>
                        {props.lastSummary}
                    </Text>
                </>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 36,
        height: 36,
        borderRadius: 18,
        overflow: 'hidden',
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 36,
    },
    caption: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    divider: { height: 1, marginTop: 12, backgroundColor: PaperInk.LINE },
    flex: { flex: 1, gap: 1 },
    link: { fontSize: 14, fontWeight: '600', color: PaperInk.ACCENT },
    patientName: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    patientRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    recap: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.PAPER,
    },
    strong: { fontWeight: '600', color: PaperInk.TEXT },
    summary: { marginTop: 8, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_READING },
});
