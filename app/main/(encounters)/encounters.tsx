/**
 * Encounters list route – every encounter, with or without an attributed subject.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { EncounterListScreen } from '@/Screen/Encounter/Home/EncounterListScreen';
import { EncounterListState } from '@/ViewModel/Encounter/List/EncounterListState';

const EncountersListRoute = observer(function EncountersListRoute(): React.JSX.Element {
    const appRouter = Container.get(AppRouter);
    const encounterList = Container.get(EncounterListState);

    useFocusEffect(
        useCallback(() => {
            void encounterList.load();
        }, [encounterList]),
    );

    return (
        <EncounterListScreen
            previews={encounterList.previews$.get()}
            onBack={() => appRouter.back()}
            onOpenEncounter={(id) => appRouter.open(RoutePath.ENCOUNTER, { encounterUuid: id })}
        />
    );
});

export default EncountersListRoute;
