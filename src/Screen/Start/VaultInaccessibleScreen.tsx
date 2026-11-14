import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import { Vault } from 'lucide-react-native';
import type React from 'react';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PillButton, ScreenFrame, TiroMark } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { StartupOrchestrator, StartupState } from '@/State/StartupOrchestrator';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';

/**
 * Vault-inaccessible screen - the keychain is unreadable right now (reboot
 * before first unlock, device asleep): never routes to onboarding, offers a
 * manual retry and follows the orchestrator as soon as the keychain answers.
 */
export const VaultInaccessibleScreen = observer(function VaultInaccessibleScreen(): React.JSX.Element {
    const { LL } = useLocalization();
    const router = useRouter();
    const orchestrator = Container.get(StartupOrchestrator);
    const state = orchestrator.stateObservable.get();

    useEffect(() => {
        const route = StartupOrchestrator.routeFor(state);
        if (route != null && state !== StartupState.VaultInaccessible) {
            router.replace(route);
        }
    }, [state, router]);

    return (
        <ScreenFrame
            isScrollable={false}
            footer={
                <PillButton
                    label={LL.vaultInaccessible.retry()}
                    onPress={() => orchestrator.run()}
                    isDisabled={state === StartupState.Booting}
                />
            }
        >
            <View style={STYLES.center}>
                <View style={STYLES.tile}>
                    <TiroMark size={76} />
                </View>
                <Text style={[TypeScale.TITLE, STYLES.centered]}>{LL.vaultInaccessible.title()}</Text>
                <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>{LL.vaultInaccessible.message()}</Text>
                <Vault size={22} color={PaperInk.TEXT_MUTED} style={STYLES.icon} />
            </View>
        </ScreenFrame>
    );
});

const STYLES = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
    centered: { textAlign: 'center' },
    icon: { marginTop: 8 },
    tile: {
        width: 96,
        height: 96,
        borderRadius: 24,
        backgroundColor: PaperInk.BRAND_GROUND,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
});
