import { Smartphone } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, GroupedList, PillButton, ScreenFrame, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { DeviceRequirement } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    requirements: ReadonlyArray<DeviceRequirement>;
    recommendedDevices: ReadonlyArray<string>;
    onLearnMore?: () => void;
}

/** Explains which hardware requirement blocks on-device transcription. */
export function IncompatibleScreen({ requirements, recommendedDevices, onLearnMore }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame
            footer={
                onLearnMore ? (
                    <PillButton label={LL.incompatible.learnMore()} kind={ButtonKind.Outline} height={52} onPress={onLearnMore} />
                ) : undefined
            }
        >
            <View style={STYLES.body}>
                <View style={STYLES.tile}>
                    <Smartphone size={30} color={PaperInk.OCHRE_INK} strokeWidth={2} />
                </View>
                <View style={STYLES.heading}>
                    <Text style={STYLES.title} accessibilityRole="header">
                        {LL.incompatible.title()}
                    </Text>
                    <Text style={STYLES.subtitle}>{LL.incompatible.subtitle()}</Text>
                </View>
                <GroupedList>
                    {requirements.map((requirement) => (
                        <View key={requirement.name} style={STYLES.row}>
                            <Text style={STYLES.name}>{requirement.name}</Text>
                            <Text style={[STYLES.value, !requirement.isMet && STYLES.valueUnmet]}>
                                {requirement.isMet ? requirement.actual : `${requirement.actual} · ${requirement.required}`}
                            </Text>
                        </View>
                    ))}
                </GroupedList>
                <Text style={STYLES.recommended}>
                    {LL.incompatible.recommendedList({ devices: recommendedDevices.join(', ') })}
                </Text>
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    body: { gap: 22, paddingTop: 40, paddingHorizontal: 8 },
    heading: { gap: 10 },
    name: { flex: 1, fontSize: 15, color: PaperInk.TEXT },
    recommended: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
    subtitle: { fontSize: 16, lineHeight: 23, color: PaperInk.TEXT_MUTED },
    tile: {
        width: 64,
        height: 64,
        borderRadius: 20,
        backgroundColor: PaperInk.OCHRE_SOFT,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: { fontSize: 30, lineHeight: 33, fontWeight: '700', letterSpacing: -0.6, color: PaperInk.TEXT },
    value: { fontSize: 15, fontWeight: '600', color: PaperInk.INK },
    valueUnmet: { color: PaperInk.DANGER_INK },
});
