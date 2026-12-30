/**
 * Kit missing route – where to look for the recovery kit and the last-resort
 * vault reset (Expo Router). Logic lives in src/ViewModel/Start/KitRecovery/KitRecoveryState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { KitMissingScreen } from '@/Screen';
import { KitRecoveryState } from '@/ViewModel/Start/KitRecovery/KitRecoveryState';

const KitMissingRoute = observer(function KitMissingRoute(): React.JSX.Element {
    const state = Container.get(KitRecoveryState);

    useEffect(() => {
        state.reset();
    }, [state]);

    return (
        <KitMissingScreen
            onEnterCode={() => state.openCodeEntry()}
            onRetryPassword={() => state.retryPassword()}
            onResetVault={() => state.openResetConfirmation()}
        />
    );
});

export default KitMissingRoute;
