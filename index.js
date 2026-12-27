/**
 * @format
 * Entry point for React Native application.
 *
 * JS errors: uncaughtException and unhandledRejection are logged with [TiroScribe].
 * AppErrorBoundary catches React render errors. Native crashes: run from Xcode (iOS)
 * or adb logcat (Android).
 */

import 'react-native-get-random-values';
import React from 'react';
import { AppRegistry } from 'react-native';
import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const _LOG = '[TiroScribe]';

function setupCrashLogging() {
    const ErrorUtils = typeof global !== 'undefined' ? global.ErrorUtils : undefined;
    if (ErrorUtils && typeof ErrorUtils.setGlobalHandler === 'function') {
        const prev = ErrorUtils.getGlobalHandler?.();
        ErrorUtils.setGlobalHandler((error, isFatal) => {
            if (typeof prev === 'function') {
                prev(error, isFatal);
            } else {
                throw error;
            }
        });
    }

    try {
        if (typeof global !== 'undefined') {
            const prev = global.onunhandledrejection;
            global.onunhandledrejection = (e) => {
                if (typeof prev === 'function') {
                    prev(e);
                }
            };
        }
    } catch (_) {}
}

setupCrashLogging();

// Storybook: baked into the bundle at build time (STORYBOOK_ENABLED is inlined
// by Babel), so a bundle built with STORYBOOK_ENABLED=true runs standalone
// (release, no Metro); normal builds never set it and register Expo Router.
let StorybookUIRoot = null;
if (process.env.STORYBOOK_ENABLED === 'true') {
    try {
        StorybookUIRoot = require('./.rnstorybook').default;
    } catch (_e) {}
}

if (StorybookUIRoot) {
    const { AppErrorBoundary } = require('./src/Components/Feedback/AppErrorBoundary');
    function Root() {
        return React.createElement(
            GestureHandlerRootView,
            { style: { flex: 1 } },
            React.createElement(AppErrorBoundary, null, React.createElement(StorybookUIRoot, null)),
        );
    }
    AppRegistry.registerComponent('main', () => Root);
} else {
    require('expo-router/entry');
}
