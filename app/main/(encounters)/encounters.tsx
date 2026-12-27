/**
 * Encounters list route – every encounter, with or without an attributed subject.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { EncounterListScreen } from '@/Screen/Encounter/Home/EncounterListScreen';
import { EncounterListState } from '@/State/Encounter/EncounterListState';

const EncountersListRoute = observer(function EncountersListRoute(): React.JSX.Element {
    const router = useRouter();
    const encounterList = Container.get(EncounterListState);

    useFocusEffect(
        useCallback(() => {
            void encounterList.load();
        }, [encounterList]),
    );

    return (
        <EncounterListScreen
            previews={encounterList.previews$.get()}
            onBack={() => router.back()}
            onOpenEncounter={(id) => router.push(`/main/encounter/${id}`)}
        />
    );
});

export default EncountersListRoute;
