import { ChevronRight, CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import {
    GroupedList,
    LargeTitle,
    ListRow,
    NavigationBar,
    Notice,
    ScreenFrame,
    SectionLabel,
    SwitchRow,
    Text,
} from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';

interface Props {
    error?: string | null;
    isBiometricOn: boolean;
    autoLockLabel?: string;
    isKitSaved?: boolean;
    onBack?: () => void;
    onBiometricChange?: (isOn: boolean) => void;
    onAutoLock?: () => void;
    onChangePassword?: () => void;
    onKit?: () => void;
}

/** Security settings: app access and encrypted vault. */
export function SecurityPageScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.settingsHome.title()} onBack={props.onBack} />
            <LargeTitle title={LL.settingsHome.security()} />
            <View style={STYLES.section}>
                <SectionLabel label={LL.securityPage.access()} />
                <GroupedList>
                    <SwitchRow
                        title={LL.securityPage.faceId()}
                        isOn={props.isBiometricOn}
                        onChange={props.onBiometricChange}
                    />
                    {props.onAutoLock === undefined ? null : (
                        <ListRow
                            title={LL.securityPage.autoLock()}
                            value={props.autoLockLabel ?? ''}
                            onPress={props.onAutoLock}
                        />
                    )}
                </GroupedList>
                {props.error != null && props.error !== '' ? (
                    <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} />
                ) : null}
            </View>
            {props.onChangePassword === undefined && props.onKit === undefined ? null : (
                <View style={STYLES.section}>
                    <SectionLabel label={LL.securityPage.vault()} />
                    <GroupedList>
                        {props.onChangePassword === undefined ? null : (
                            <ListRow title={LL.securityPage.changePassword()} onPress={props.onChangePassword} />
                        )}
                        {props.onKit === undefined ? null : (
                            <ListRow
                                title={LL.securityPage.kit()}
                                trailing={
                                    <View style={STYLES.kitTrailing}>
                                        {props.isKitSaved ? (
                                            <Text style={STYLES.kitSaved}>{LL.securityPage.kitSaved()}</Text>
                                        ) : null}
                                        <ChevronRight size={16} color={PaperInk.LINE_STRONG} strokeWidth={2.6} />
                                    </View>
                                }
                                onPress={props.onKit}
                            />
                        )}
                    </GroupedList>
                </View>
            )}
            <Text style={STYLES.footnote}>{LL.securityPage.footnote()}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    footnote: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_MUTED, paddingHorizontal: 16 },
    kitSaved: { fontSize: 14, fontWeight: '600', color: PaperInk.INK },
    kitTrailing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    section: { gap: 8 },
});
