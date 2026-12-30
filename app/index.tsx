import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { AsrEngineSetting } from '@/InferenceModel/Asr';
import { LaunchScreen } from '@/Screen/Start/LaunchScreen';
import { AppStartup, StartupState } from '@/ViewModel/Start/AppStartup';
import { SplashScreenHider } from '@/ViewModel/Start/SplashScreenHider';

/**
 * Gate screen – Single boot entry point.
 * Runs the AppStartup cold boot once, shows the launch screen; every
 * startup state, boot destinations included, routes through routeFor.
 * No other screen mounts until this gate completes.
 */
export default observer(function GateScreen(): React.JSX.Element | null {
    const appRouter = Container.get(AppRouter);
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
            .then(() => appStartup.start());
    }, [appStartup.start]);

    const state = appStartup.stateObservable.get();

    useEffect(() => {
        if (state === StartupState.Booting) {
            return;
        }
        splash.hide();

        const route = AppStartup.routeFor(state);
        if (route !== null) {
            appRouter.replace(route);
        }
    }, [state, appRouter, splash.hide]);

    return <LaunchScreen />;
});
