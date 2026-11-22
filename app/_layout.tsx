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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { View } from 'react-native';
import { setTelemetryEnabled } from 'react-native-executorch';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppErrorBoundary } from '@/Components/AppErrorBoundary';
import { AppToast } from '@/Components/AppToast';
import ObservedGlobalActivityBar from '@/Components/GlobalActivityBar';
import { ServicesProvider } from '@/Context/ServicesProvider';
import { initAppLocale } from '@/Localization';
import { APP_THEME } from '@/theme/AppTheme';
import DevOverlayGate from './dev-overlay';

const queryClient = new QueryClient();

const services = {
    speakerProcessor: null,
    anonymizerService: null,
    audioProcessingService: null,
};

export default function RootLayout(): React.JSX.Element {
    useEffect(() => {
        initAppLocale();
    }, []);

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <AppErrorBoundary>
                <SafeAreaProvider>
                    <QueryClientProvider client={queryClient}>
                        <PaperProvider theme={APP_THEME}>
                            <ServicesProvider services={services}>
                                <View style={{ flex: 1 }}>
                                    <Slot />
                                    <ObservedGlobalActivityBar />
                                    {/* SAFETY: in release bundling metro.config.js resolves
                                     * the gate to an empty module, so the default
                                     * export is undefined and nothing renders. */}
                                    {DevOverlayGate != null && <DevOverlayGate />}
                                </View>
                                <AppToast />
                            </ServicesProvider>
                        </PaperProvider>
                    </QueryClientProvider>
                </SafeAreaProvider>
            </AppErrorBoundary>
        </GestureHandlerRootView>
    );
}
