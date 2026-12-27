import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { Container } from '@/Core/Container';
import { ProfilePageScreen } from '@/Screen/Setting/ProfilePageScreen';
import { SettingsState } from '@/State/Settings/SettingsState';

/** Settings profile route: the therapist's working language and email. */
export const SettingsProfileRoute = observer(function SettingsProfileRoute(): React.JSX.Element {
    const router = useRouter();
    const settings = Container.get(SettingsState);

    return (
        <ProfilePageScreen
            language={settings.languageLabel.get()}
            email={settings.email.get()}
            onBack={() => router.back()}
        />
    );
});

export default SettingsProfileRoute;
