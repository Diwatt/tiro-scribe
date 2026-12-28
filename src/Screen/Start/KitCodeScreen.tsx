import { TriangleAlert } from 'lucide-react-native';
import type React from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';
import { LargeTitle, PillButton, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { RecoveryCode } from '@/Security';
import { KitCodeResult } from '@/State/Start/KitCodeResult';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { TypeScale } from '@/theme/TypeScale';
import { KitCodeBoxes } from './KitCodeBoxes';
import { KitCodeMissingLink } from './KitCodeMissingLink';
import { KitCodeRefusedNotice } from './KitCodeRefusedNotice';

interface Props {
    code: string;
    result: KitCodeResult;
    onCodeChange?: (value: string) => void;
    onContinue?: () => void;
    onOpenMissing?: () => void;
}

/** Recovery-kit code entry: three visual groups above one pasteable field, with
 * verifying, refused and unreadable states. */
export function KitCodeScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    if (props.result === KitCodeResult.Verifying) {
        return (
            <ScreenFrame isScrollable={false}>
                <View style={STYLES.center}>
                    <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
                    <Text style={[TypeScale.TITLE, STYLES.centered]} accessibilityRole="header">
                        {LL.kitRecovery.verifyingTitle()}
                    </Text>
                    <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>{LL.kitRecovery.verifyingBody()}</Text>
                </View>
            </ScreenFrame>
        );
    }

    if (props.result === KitCodeResult.Unreadable) {
        return (
            <ScreenFrame
                isScrollable={false}
                footer={
                    <>
                        <PillButton label={LL.shell.retry()} onPress={props.onContinue} />
                        <KitCodeMissingLink onPress={props.onOpenMissing} />
                    </>
                }
            >
                <View style={STYLES.center}>
                    <View style={STYLES.tile}>
                        <TriangleAlert size={30} color={PaperInk.OCHRE_INK} strokeWidth={2} />
                    </View>
                    <Text style={[TypeScale.TITLE, STYLES.centered]} accessibilityRole="header">
                        {LL.kitRecovery.codeUnreadableTitle()}
                    </Text>
                    <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>{LL.kitRecovery.codeUnreadableBody()}</Text>
                </View>
            </ScreenFrame>
        );
    }

    const isValidCode = RecoveryCode.isValidCode(props.code);

    return (
        <ScreenFrame
            footer={
                <>
                    <PillButton
                        label={LL.kitRecovery.continue()}
                        onPress={props.onContinue}
                        isDisabled={!isValidCode}
                    />
                    <KitCodeMissingLink onPress={props.onOpenMissing} />
                </>
            }
        >
            <LargeTitle title={LL.kitRecovery.codeTitle()} subtitle={LL.kitRecovery.codeSubtitle()} isCompact />
            {props.result === KitCodeResult.Refused ? (
                <KitCodeRefusedNotice
                    title={LL.kitRecovery.codeRefusedTitle()}
                    body={LL.kitRecovery.codeRefusedBody()}
                />
            ) : null}
            <View style={STYLES.form}>
                <KitCodeBoxes code={props.code} />
                <TextInput
                    value={props.code}
                    onChangeText={props.onCodeChange}
                    accessibilityLabel={LL.kitStep.codeLabel()}
                    placeholder={LL.kitStep.codeLabel()}
                    placeholderTextColor={PaperInk.TEXT_MUTED}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    spellCheck={false}
                    autoComplete="off"
                    keyboardType="default"
                    style={Typeface.resolve(STYLES.input)}
                />
            </View>
            <Text style={TypeScale.CAPTION}>{LL.kitRecovery.codeHint()}</Text>
            <Text style={TypeScale.CAPTION}>{LL.kitRecovery.codeFootnote()}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
    centered: { textAlign: 'center' },
    form: { gap: 12, paddingHorizontal: 4 },
    input: {
        minHeight: Metric.TOUCH,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: Metric.RADIUS_SMALL,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
        fontSize: 18,
        color: PaperInk.TEXT,
        textAlign: 'center',
        letterSpacing: 1.5,
    },
    tile: {
        width: 64,
        height: 64,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 20,
        backgroundColor: PaperInk.OCHRE_SOFT,
    },
});
