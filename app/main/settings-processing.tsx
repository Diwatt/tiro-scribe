import { useRouter } from 'expo-router';
import type React from 'react';
import { ProcessingPageScreen } from '@/Screen/Setting/ProcessingPageScreen';

/** Settings processing route: no processing preference is persisted yet, so no timing is checked. */
export default function SettingsProcessingRoute(): React.JSX.Element {
    const router = useRouter();

    return <ProcessingPageScreen timing={null} isSummaryPrepared={false} isNotifying={false} onBack={() => router.back()} />;
}
