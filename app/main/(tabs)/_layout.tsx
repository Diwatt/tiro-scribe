/**
 * Tabs layout – Encounters, Patients, Settings, on a floating translucent bar.
 */

import { Tabs } from 'expo-router';
import { Mic, SlidersHorizontal, Users } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';

export default function TabsLayout(): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Tabs
            screenOptions={{
                headerShown: false,
                tabBarActiveTintColor: PaperInk.INK,
                tabBarInactiveTintColor: PaperInk.TEXT_MUTED,
                tabBarActiveBackgroundColor: PaperInk.ACCENT_SOFT,
                tabBarStyle: STYLES.bar,
                tabBarItemStyle: STYLES.item,
                tabBarLabelStyle: STYLES.label,
            }}
        >
            <Tabs.Screen
                name="index"
                options={{
                    title: LL.shell.tabEncounters(),
                    tabBarIcon: ({ color }) => <Mic size={23} color={color} strokeWidth={2.1} />,
                }}
            />
            <Tabs.Screen
                name="patients"
                options={{
                    title: LL.shell.tabPatients(),
                    tabBarIcon: ({ color }) => <Users size={23} color={color} strokeWidth={2.1} />,
                }}
            />
            <Tabs.Screen
                name="settings"
                options={{
                    title: LL.shell.tabSettings(),
                    tabBarIcon: ({ color }) => <SlidersHorizontal size={23} color={color} strokeWidth={2.1} />,
                }}
            />
        </Tabs>
    );
}

const STYLES = StyleSheet.create({
    bar: {
        position: 'absolute',
        left: 20,
        right: 20,
        bottom: 26,
        height: 66,
        paddingBottom: 0,
        paddingHorizontal: 6,
        borderRadius: 33,
        borderTopWidth: 0,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.95)',
        backgroundColor: 'rgba(255,255,255,0.82)',
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.12,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: 10 },
        elevation: 8,
    },
    item: { height: 54, marginTop: 6, borderRadius: 27, overflow: 'hidden' },
    label: Typeface.resolve({ fontSize: 11, fontWeight: '600' }),
});
