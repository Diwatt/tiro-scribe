import { UserPlus, Users } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, IconTile, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { PatientColor } from '@/theme/PatientColor';
import { Tone } from '@/theme/Tone';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';

import { PatientChoice } from './PatientChoice';

interface Props {
    closestPatientName: string | null;
    closestPatient: PatientPreviewView | null;
    onAssignToClosest?: () => void;
    onChooseOtherPatient?: () => void;
    onOpenNameZone?: () => void;
}

/** The answers offered for an unconfirmed voice: the closest subject when there is one, another, or a new one. */
export function ChoiceList(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const name = props.closestPatientName;
    const closest = props.closestPatient;

    return (
        <View style={STYLES.section}>
            <Text style={STYLES.title} accessibilityRole="header">
                {LL.patientIdentification.associationTitle()}
            </Text>
            {name === null ? null : <Text style={STYLES.hint}>{LL.patientIdentification.closest({ name })}</Text>}
            <GroupedList>
                {name === null ? null : (
                    <PatientChoice
                        leading={
                            <Text style={[STYLES.avatar, PatientColor.of(closest?.id ?? name).getAvatarStyle()]}>
                                {closest?.patientInitial ?? name.charAt(0).toLocaleUpperCase()}
                            </Text>
                        }
                        label={LL.patientIdentification.itIs({ name })}
                        detail={closest === null ? null : `${closest.meta} · ${closest.lastSeen}`}
                        onPress={props.onAssignToClosest}
                    />
                )}
                <PatientChoice
                    leading={<IconTile icon={Users} tone={Tone.Accent} size={40} isRound />}
                    label={name === null ? LL.patientIdentification.chooseAny() : LL.patientIdentification.chooseOther()}
                    onPress={props.onChooseOtherPatient}
                />
                <PatientChoice
                    leading={<IconTile icon={UserPlus} tone={Tone.Accent} size={40} isRound />}
                    label={name === null ? LL.patientIdentification.newPatient() : LL.patientIdentification.noneOfThem()}
                    detail={name === null ? null : LL.patientIdentification.newPatient()}
                    onPress={props.onOpenNameZone}
                />
            </GroupedList>
        </View>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        overflow: 'hidden',
        fontSize: 14,
        fontWeight: '700',
        lineHeight: 40,
        textAlign: 'center',
    },
    hint: { paddingHorizontal: 4, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    section: { gap: 10 },
    title: { paddingHorizontal: 4, fontSize: 20, fontWeight: '700', color: PaperInk.TEXT },
});
