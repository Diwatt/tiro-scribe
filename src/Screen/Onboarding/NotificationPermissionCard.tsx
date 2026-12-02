import { BellRing } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Panel, PillButton, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { FontFamily } from '@/theme/FontFamily';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    isBusy: boolean;
    onRequest: () => void;
    onDecline: () => void;
}

/** The explanatory card the onboarding shows before the system notification dialog. */
export function NotificationPermissionCard({ isBusy, onRequest, onDecline }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel style={STYLES.card}>
            <Text style={STYLES.title}>{LL.backgroundExecution.permissionTitle()}</Text>
            <Text style={STYLES.body}>{LL.backgroundExecution.permissionBody()}</Text>
            <PillButton
                label={LL.backgroundExecution.permissionAllow()}
                icon={BellRing}
                onPress={onRequest}
                isDisabled={isBusy}
                height={48}
            />
            <Pressable
                onPress={onDecline}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={LL.backgroundExecution.permissionLater()}
                style={STYLES.later}
            >
                <Text style={STYLES.laterText}>{LL.backgroundExecution.permissionLater()}</Text>
            </Pressable>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    card: { gap: 12 },
    later: { alignItems: 'center', paddingVertical: 6 },
    laterText: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    title: { fontSize: 18, lineHeight: 24, fontFamily: FontFamily.READING, color: PaperInk.TEXT },
});
