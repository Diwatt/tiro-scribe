/**
 * Encounter saved – shown right after a recording ends; params: duration, range.
 */

import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { EncounterSavedScreen } from '@/Screen/Encounter/Recording/EncounterSavedScreen';

export default function EncounterSavedRoute(): React.JSX.Element {
    const { duration, range } = useLocalSearchParams<{ duration?: string; range?: string }>();

    return (
        <EncounterSavedScreen
            duration={duration ?? ''}
            timeRange={range ?? ''}
            onDone={() => Container.get(AppRouter).replace(RoutePath.HOME)}
        />
    );
}
