/**
 * Main app layout – stack with tabs and modal screens (recording).
 */

import { Stack } from 'expo-router';
import type React from 'react';

export default function MainLayout(): React.JSX.Element {
    return (
        <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen
                name="(recording)/recording"
                options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen
                name="(recording)/encounter-saved"
                options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen
                name="(recording)/pre-encounter"
                options={{
                    presentation: 'transparentModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen
                name="(encounters)/encounter-export/[id]"
                options={{
                    presentation: 'transparentModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen name="(settings)/models" />
            <Stack.Screen name="(encounters)/analysis/[id]" />
            <Stack.Screen name="(encounters)/identify/[encounterId]" />
            <Stack.Screen name="(settings)/settings-voice" />
            <Stack.Screen name="(settings)/settings-profile" />
            <Stack.Screen name="(settings)/settings-security" />
            <Stack.Screen name="(settings)/settings-storage" />
            <Stack.Screen name="(settings)/settings-processing" />
            <Stack.Screen name="(patients)/patient/[id]" />
            <Stack.Screen name="(patients)/patient-search/[id]" />
            <Stack.Screen name="(encounters)/voice-history/[id]" />
            <Stack.Screen name="(encounters)/encounter-note/[id]" />
            <Stack.Screen name="(encounters)/note-comparison/[id]" />
            <Stack.Screen name="(encounters)/encounters" />
        </Stack>
    );
}
