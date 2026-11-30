import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import type React from 'react';
import { useState } from 'react';
import { SettingsHomeScreen } from './Setting/SettingsHomeScreen';

/** Settings tab. Tapping "About" five times opens the developer console. */
export function SettingsScreen(): React.JSX.Element {
    const router = useRouter();
    const [nbAboutTaps, setNbAboutTaps] = useState(0);
    const requiredTaps = 5;

    const handleAbout = (): void => {
        const nextNbAboutTaps = nbAboutTaps + 1;
        setNbAboutTaps(nextNbAboutTaps >= requiredTaps ? 0 : nextNbAboutTaps);
        if (nextNbAboutTaps >= requiredTaps) {
            router.push('/dev-console');
        }
    };

    return (
        <SettingsHomeScreen
            initials=""
            profileDetail=""
            securityValue=""
            storageValue=""
            processingValue=""
            version={Constants.expoConfig?.version ?? ''}
            onVoice={() => router.push('/main/settings-voice')}
            onAbout={handleAbout}
        />
    );
}

