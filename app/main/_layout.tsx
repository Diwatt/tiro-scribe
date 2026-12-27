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
                name="recording"
                options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen
                name="encounter-saved"
                options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen
                name="pre-encounter"
                options={{
                    presentation: 'transparentModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen
                name="encounter-export/[id]"
                options={{
                    presentation: 'transparentModal',
                    animation: 'fade',
                }}
            />
            <Stack.Screen name="models" />
            <Stack.Screen name="analysis/[id]" />
            <Stack.Screen name="settings-voice" />
            <Stack.Screen name="settings-profile" />
            <Stack.Screen name="settings-security" />
            <Stack.Screen name="settings-storage" />
            <Stack.Screen name="settings-processing" />
            <Stack.Screen name="patient/[id]" />
            <Stack.Screen name="voice-history/[id]" />
            <Stack.Screen name="encounters" />
        </Stack>
    );
}
