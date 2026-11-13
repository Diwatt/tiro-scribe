/**
 * Gate screen – Single boot entry point.
 * Runs AppBoot once, shows spinner, redirects to the boot route; the
 * StartupOrchestrator state drives the post-bootstrap routing.
 * No other screen mounts until this gate completes.
 */

import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { Container } from '@/Core/Container';
import { LaunchScreen } from '@/Screen/Start/LaunchScreen';
import { AppBoot } from '../src/State/Start/AppBoot';
import { Splash } from '../src/State/Start/Splash';
import { StartupOrchestrator, StartupState } from '../src/State/StartupOrchestrator';

export default observer(function GateScreen(): React.JSX.Element | null {
    const router = useRouter();
    const bootStarted = useRef(false);
    const startupOrchestrator = useMemo(() => Container.get(StartupOrchestrator), []);
    const splash = useMemo(() => Container.get(Splash), []);

    useEffect(() => {
        if (bootStarted.current) {
            return;
        }
        bootStarted.current = true;

        (async () => {
            const destination = await Container.get(AppBoot).start();
            if (destination != null) {
                router.replace(destination);
                await splash.hide();
            }
        })();
    }, [router, splash.hide]);

    const state = startupOrchestrator.stateObservable.get();

    useEffect(() => {
        if (state === StartupState.Booting) {
            return;
        }
        splash.hide();

        if (state === StartupState.HardwareRejected) {
            router.replace('/incompatible');
            return;
        }
        if (state === StartupState.Onboarding) {
            router.replace('/onboarding');
            return;
        }
        if (state === StartupState.Ready) {
            router.replace('/main');
        }
    }, [state, router, splash.hide]);

    return <LaunchScreen />;
});
