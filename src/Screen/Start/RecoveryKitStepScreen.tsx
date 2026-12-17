import { Check, CircleAlert, Copy, Printer } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { OnboardingStepFrame } from './OnboardingStepFrame';

interface Props {
    step: number;
    total: number;
    codeGroups: readonly string[];
    isStored: boolean;
    isCopied?: boolean;
    isBiometryOn?: boolean;
    error?: string;
    onToggleStored?: () => void;
    onToggleBiometry?: () => void;
    onPrint?: () => void;
    onCopy?: () => void;
    onContinue?: () => void;
}

/** Onboarding recovery step: shows the recovery code; continuing requires confirming it is stored. */
export function RecoveryKitStepScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbOccurrencesByGroup = new Map<string, number>();
    const codeGroups = props.codeGroups.map((group) => {
        const nbOccurrences = nbOccurrencesByGroup.get(group) ?? 0;
        nbOccurrencesByGroup.set(group, nbOccurrences + 1);

        return { group, key: `${group}-${nbOccurrences}` };
    });

    return (
        <OnboardingStepFrame
            step={props.step}
            total={props.total}
            gap={18}
            overline={LL.kitStep.step({ current: props.step })}
            title={LL.kitStep.title()}
            subtitle={LL.kitStep.subtitle()}
            footer={
                <PillButton label={LL.kitStep.continue()} onPress={props.onContinue} isDisabled={!props.isStored} />
            }
        >
            <Panel isTonal style={STYLES.panel}>
                <Text style={[TypeScale.OVERLINE, STYLES.codeLabel]}>{LL.kitStep.codeLabel()}</Text>
                <View style={STYLES.code}>
                    {codeGroups.map(({ group, key }) => (
                        <Text key={key} style={STYLES.group}>
                            {group}
                        </Text>
                    ))}
                </View>
            </Panel>
            <View style={STYLES.actions}>
                <View style={STYLES.action}>
                    <PillButton
                        label={LL.kitStep.print()}
                        icon={Printer}
                        kind={ButtonKind.Outline}
                        height={52}
                        onPress={props.onPrint}
                    />
                </View>
                <View style={STYLES.action}>
                    <PillButton
                        label={props.isCopied ? LL.kitStep.copied() : LL.kitStep.copy()}
                        icon={Copy}
                        kind={ButtonKind.Outline}
                        height={52}
                        onPress={props.onCopy}
                    />
                </View>
            </View>
            <Pressable
                onPress={props.onToggleStored}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: props.isStored }}
                style={STYLES.check}
            >
                <View style={[STYLES.box, props.isStored && STYLES.boxOn]}>
                    {props.isStored ? <Check size={16} color={PaperInk.WHITE} strokeWidth={3} /> : null}
                </View>
                <Text style={STYLES.checkText}>{LL.kitStep.stored()}</Text>
            </Pressable>
            <Pressable
                onPress={props.onToggleBiometry}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: props.isBiometryOn ?? false }}
                style={STYLES.check}
            >
                <View style={[STYLES.box, props.isBiometryOn && STYLES.boxOn]}>
                    {props.isBiometryOn ? <Check size={16} color={PaperInk.WHITE} strokeWidth={3} /> : null}
                </View>
                <Text style={STYLES.checkText}>{LL.kitStep.enableBiometry()}</Text>
            </Pressable>
            {props.error ? <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} /> : null}
        </OnboardingStepFrame>
    );
}

const STYLES = StyleSheet.create({
    action: { flex: 1 },
    actions: { flexDirection: 'row', gap: 10 },
    box: {
        width: 24,
        height: 24,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: PaperInk.LINE_STRONG,
        alignItems: 'center',
        justifyContent: 'center',
    },
    boxOn: { backgroundColor: PaperInk.PROGRESS, borderColor: PaperInk.PROGRESS },
    check: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 48,
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    checkText: { flex: 1, fontSize: 15, lineHeight: 21, color: PaperInk.TEXT },
    code: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
    codeLabel: { fontSize: 12, letterSpacing: 0.7 },
    group: {
        width: '33.333%',
        fontSize: 19,
        fontWeight: '500',
        letterSpacing: 0.8,
        color: PaperInk.INK,
        fontVariant: ['tabular-nums'],
    },
    panel: { padding: 20, gap: 14, borderRadius: 22 },
});
