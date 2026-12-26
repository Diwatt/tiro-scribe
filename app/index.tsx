/**
 * Gate screen – Single boot entry point.
 * Runs the AppStartup cold boot once, shows the launch screen; every
 * startup state, boot destinations included, routes through routeFor.
 * No other screen mounts until this gate completes.
 */

import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { Container } from '@/Core/Container';
import { AsrEngineSetting } from '@/InferenceModel/Asr';
import { LaunchScreen } from '@/Screen/Start/LaunchScreen';
import { AppStartup, StartupState } from '../src/State/Start/AppStartup';
import { SplashScreenHider } from '../src/State/Start/SplashScreenHider';

export default observer(function GateScreen(): React.JSX.Element | null {
    const router = useRouter();
    const bootStarted = useRef(false);
    const appStartup = useMemo(() => Container.get(AppStartup), []);
    const splash = useMemo(() => Container.get(SplashScreenHider), []);

    useEffect(() => {
        if (bootStarted.current) {
            return;
        }
        bootStarted.current = true;

        void Container.get(AsrEngineSetting)
            .load()
            .then(() => Container.get(AppStartup).start());
    }, []);

    const state = appStartup.stateObservable.get();

    useEffect(() => {
        if (state === StartupState.Booting) {
            return;
        }
        splash.hide();

        const route = AppStartup.routeFor(state);
        if (route != null) {
            router.replace(route);
        }
    }, [state, router, splash.hide]);

    return <LaunchScreen />;
});
