import { ChevronLeft } from 'lucide-react-native';
import type React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { RoundIconButton, ScreenFrame, StepProgress, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    step: number;
    total: number;
    overline: string;
    title: string;
    subtitle: string;
    children: ReactNode;
    footer: ReactNode;
    gap?: number;
    onBack?: () => void;
}

/** Shared layout of the onboarding steps: back, progress, heading, content, pinned action. */
export function OnboardingStepFrame({
    step,
    total,
    overline,
    title,
    subtitle,
    children,
    footer,
    gap = 14,
    onBack,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame footer={footer}>
            <View style={{ gap }}>
                <View style={STYLES.top}>
                    {onBack ? (
                        <RoundIconButton icon={ChevronLeft} label={LL.shell.back()} onPress={onBack} />
                    ) : (
                        <View style={STYLES.spacer} />
                    )}
                    <StepProgress current={step} total={total} label={LL.vault.progress({ current: step, total })} />
                </View>
                <View style={STYLES.heading}>
                    <Text style={TypeScale.OVERLINE}>{overline}</Text>
                    <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                        {title}
                    </Text>
                    <Text style={TypeScale.SUBHEAD}>{subtitle}</Text>
                </View>
                {children}
            </View>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    heading: { gap: 6, paddingHorizontal: 4 },
    spacer: { width: 44, height: 44 },
    title: { fontSize: 30, lineHeight: 33, letterSpacing: -0.6 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
