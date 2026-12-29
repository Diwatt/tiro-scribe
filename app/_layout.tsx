/**
 * Root layout – Providers only. Always renders <Slot />.
 * Boot sequence lives in app/index.tsx (GateScreen) via AppStartup.
 */

import 'react-native-get-random-values';
import { install as installQuickCrypto } from 'react-native-quick-crypto';

installQuickCrypto();

// Politique « rien ne sort » : analytics ExecuTorch activées par défaut (ai.swmansion.com)
setTelemetryEnabled(false);

import 'react-native-gesture-handler';
import {
    IBMPlexMono_300Light,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
    IBMPlexMono_600SemiBold,
    IBMPlexMono_700Bold,
} from '@expo-google-fonts/ibm-plex-mono';
import {
    IBMPlexSans_300Light,
    IBMPlexSans_300Light_Italic,
    IBMPlexSans_400Regular,
    IBMPlexSans_400Regular_Italic,
    IBMPlexSans_500Medium,
    IBMPlexSans_500Medium_Italic,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_600SemiBold_Italic,
    IBMPlexSans_700Bold,
    IBMPlexSans_700Bold_Italic,
    useFonts,
} from '@expo-google-fonts/ibm-plex-sans';
import { Parisienne_400Regular } from '@expo-google-fonts/parisienne';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { View } from 'react-native';
import { setTelemetryEnabled } from 'react-native-executorch';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppErrorBoundary } from '@/Components/Feedback/AppErrorBoundary';
import { AppToast } from '@/Components/Feedback/AppToast';
import { ObservedGlobalActivityBar } from '@/Components/Feedback/GlobalActivityBar';
import { initAppLocale } from '@/Localization';
import { APP_THEME } from '@/theme/AppTheme';
import DevToolsLoader from './(dev)/dev-overlay';

const queryClient = new QueryClient();
const APP_FONTS = {
    IBMPlexMono_300Light,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
    IBMPlexMono_600SemiBold,
    IBMPlexMono_700Bold,
    IBMPlexSans_300Light,
    IBMPlexSans_300Light_Italic,
    IBMPlexSans_400Regular,
    IBMPlexSans_400Regular_Italic,
    IBMPlexSans_500Medium,
    IBMPlexSans_500Medium_Italic,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_600SemiBold_Italic,
    IBMPlexSans_700Bold,
    IBMPlexSans_700Bold_Italic,
    Parisienne_400Regular,
};

export default function RootLayout(): React.JSX.Element {
    const [areFontsLoaded, fontError] = useFonts(APP_FONTS);

    useEffect(() => {
        initAppLocale();
    }, []);

    // System fonts are the fallback if Plex fails to load.
    if (!areFontsLoaded && fontError === null) {
        return <View style={{ flex: 1 }} />;
    }

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <AppErrorBoundary>
                <SafeAreaProvider>
                    <QueryClientProvider client={queryClient}>
                        <PaperProvider theme={APP_THEME}>
                            <View style={{ flex: 1 }}>
                                <Slot />
                                <ObservedGlobalActivityBar />
                                {/* SAFETY: in release bundling metro.config.js resolves
                                 * the gate to the empty module (module.exports = {}),
                                 * so the default import is an object, not a component:
                                 * only a function renders. */}
                                {typeof DevToolsLoader === 'function' && <DevToolsLoader />}
                            </View>
                            <AppToast />
                        </PaperProvider>
                    </QueryClientProvider>
                </SafeAreaProvider>
            </AppErrorBoundary>
        </GestureHandlerRootView>
    );
}
