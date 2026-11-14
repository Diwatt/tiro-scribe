import type React from 'react';
import { useState } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { EncounterTab } from '@/Screen/Display';
import { EncounterDetailScreen } from './Encounter/EncounterDetailScreen';
import { EncounterSample } from './Encounter/EncounterSample';

/** Encounter route, shown with the hard-coded sample until real encounters are wired. */
export function TranscriptDetailScreen(): React.JSX.Element {
    const [selectedTab, setSelectedTab] = useState(EncounterTab.Transcript);

    return (
        <EncounterDetailScreen
            patientName={EncounterSample.PATIENT_NAME}
            rank={EncounterSample.RANK}
            title={EncounterSample.TITLE}
            duration={`${EncounterSample.DURATION_MINUTES} min`}
            lines={EncounterSample.LINES}
            voice={EncounterSample.VOICE}
            selectedTab={selectedTab}
            onSelectTab={setSelectedTab}
            onBack={() => Container.get(AppRouter).back()}
        />
    );
}
