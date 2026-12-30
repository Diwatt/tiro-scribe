import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { SecurityPageScreen } from '@/Screen/Settings/SecurityPageScreen';
import { SettingsState } from '@/ViewModel/Settings/SettingsState';

/** Settings security route: the unlock methods the vault keyfile carries. The biometry
 * toggle enrolls/revokes the keyfile slot; auto-lock and the recovery kit backup
 * have no persistence yet, so they stay blank. */
export const SettingsSecurityRoute = observer(function SettingsSecurityRoute(): React.JSX.Element {
    const settings = Container.get(SettingsState);
    const view = settings.securityView$.get();

    return (
        <SecurityPageScreen
            error={view.error}
            isBiometricOn={view.isBiometricOn}
            onBack={() => settings.goBack()}
            onBiometricChange={(isOn) => {
                void settings.setBiometricEnabled(isOn);
            }}
        />
    );
});

export default SettingsSecurityRoute;
