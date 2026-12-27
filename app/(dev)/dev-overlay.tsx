/**
 * Dev tools loader (dev builds only). The root layout mounts it above every
 * screen: the overlay pill/panel and the floating dev-console launcher. Metro
 * resolves this file to an empty module in release bundles and blocks the
 * file entirely (metro.config.js, proved by `pnpm proof:bundle`).
 */

import type React from 'react';
import { Fragment, useEffect, useState } from 'react';
import type { ComponentType } from 'react';

export default function DevToolsLoader(): React.JSX.Element | null {
    const [overlay, setOverlay] = useState<ComponentType | null>(null);
    const [launcher, setLauncher] = useState<ComponentType | null>(null);

    useEffect(() => {
        let mounted = true;
        // SAFETY: dynamic import on purpose: Metro blocks the overlay graph from release bundles.
        import('../../src/DevConsole/index')
            .then((devConsole) => {
                if (mounted) {
                    setOverlay(() => devConsole.DevOverlay);
                    setLauncher(() => devConsole.DevConsoleLauncher);
                }
            })
            .catch(() => undefined);

        return () => {
            mounted = false;
        };
    }, []);

    const Overlay = overlay;
    const Launcher = launcher;

    return (
        <Fragment>
            {Overlay != null && <Overlay />}
            {Launcher != null && <Launcher />}
        </Fragment>
    );
}
