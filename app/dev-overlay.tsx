/**
 * Dev overlay gate (dev builds only). The root layout mounts it above every
 * screen; Metro resolves this file to an empty module in release bundles and
 * blocks the file entirely (metro.config.js, proved by `pnpm proof:bundle`).
 */

import type React from 'react';
import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';

export default function DevOverlayGate(): React.JSX.Element | null {
    const [overlay, setOverlay] = useState<ComponentType | null>(null);

    useEffect(() => {
        let mounted = true;
        // SAFETY: dynamic import on purpose: Metro blocks the overlay graph from release bundles.
        import('../src/DevConsole')
            .then((devConsole) => {
                if (mounted) {
                    setOverlay(() => devConsole.DevOverlay);
                }
            })
            .catch(() => undefined);

        return () => {
            mounted = false;
        };
    }, []);

    if (overlay == null) {
        return null;
    }
    const Overlay = overlay;

    return <Overlay />;
}
