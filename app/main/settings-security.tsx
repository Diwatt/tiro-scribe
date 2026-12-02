import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { Container } from '@/Core/Container';
import { SecurityPageScreen } from '@/Screen/Setting/SecurityPageScreen';
import { SettingsState } from '@/State/SettingsState';

/** Settings security route: the unlock methods the vault keyfile carries. Auto-lock and the
 * recovery kit backup have no persistence yet, so they stay blank. */
export const SettingsSecurityRoute = observer(function SettingsSecurityRoute(): React.JSX.Element {
    const router = useRouter();
    const settings = Container.get(SettingsState);

    return (
        <SecurityPageScreen
            isBiometricOn={settings.isBiometricOn.get()}
            autoLockLabel=""
            isKitSaved={false}
            onBack={() => router.back()}
        />
    );
});

export default SettingsSecurityRoute;
