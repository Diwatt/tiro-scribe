import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { ProfilePageScreen } from '@/Screen/Settings/ProfilePageScreen';
import { SettingsState } from '@/ViewModel/Settings/SettingsState';

/** Settings profile route: the therapist's working language and email. */
export const SettingsProfileRoute = observer(function SettingsProfileRoute(): React.JSX.Element {
    const settings = Container.get(SettingsState);
    const view = settings.profileView$.get();

    return (
        <ProfilePageScreen
            language={view.language}
            email={view.email}
            onBack={() => settings.goBack()}
        />
    );
});

export default SettingsProfileRoute;
