import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { ProcessingPageScreen } from '@/Screen/Setting/ProcessingPageScreen';
import { SettingsState } from '@/State/Settings/SettingsState';

/** Settings processing route: the timing and summary preferences, read from
 * the therapist row and persisted back on change. The notify preference is
 * persisted on `Therapist` but not rendered until delivery ships. */
export const SettingsProcessingRoute = observer(function SettingsProcessingRoute(): React.JSX.Element {
    const router = useRouter();
    const settings = Container.get(SettingsState);

    useEffect(() => {
        void settings.load();
    }, [settings]);

    return (
        <ProcessingPageScreen
            timing={settings.processingTiming.get()}
            isSummaryPrepared={settings.isSummaryPrepared.get()}
            onBack={() => router.back()}
            onTimingChange={(timing) => void settings.saveTiming(timing)}
            onSummaryChange={(isOn) => void settings.saveSummaryPrepared(isOn)}
        />
    );
});

export default SettingsProcessingRoute;
