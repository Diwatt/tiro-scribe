/**
 * Recovery route – explicit path for an interrupted vault setup or a vault that
 * will not open: binds the recovery state to its screen (Expo Router). Logic
 * lives in src/ViewModel/Start/Recovery/BrokenVaultState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { BrokenVaultScreen } from '@/Screen';
import { BrokenVaultState } from '@/ViewModel/Start/Recovery/BrokenVaultState';

const RecoveryRoute = observer(function RecoveryRoute(): React.JSX.Element {
    const state = Container.get(BrokenVaultState);
    const view = state.view$.get();

    return (
        <BrokenVaultScreen
            cause={view.cause}
            isAwaitingConfirmation={view.isAwaitingConfirmation}
            isBusy={view.isBusy}
            error={view.error}
            onRetry={() => void state.retry()}
            onProposeReset={() => state.proposeReset()}
            onCancelReset={() => state.cancelReset()}
            onConfirmReset={() => void state.resetVault()}
        />
    );
});

export default RecoveryRoute;
