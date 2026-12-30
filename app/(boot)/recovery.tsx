/**
 * Recovery route – explicit path for an interrupted vault setup or a vault that
 * will not open: binds the recovery state to its screen (Expo Router). Logic
 * lives in src/ViewModel/Start/Recovery/OrphanVaultResetState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { VaultRecoveryScreen } from '@/Screen';
import { OrphanVaultResetState } from '@/ViewModel/Start/Recovery/OrphanVaultResetState';

const RecoveryRoute = observer(function RecoveryRoute(): React.JSX.Element {
    const state = Container.get(OrphanVaultResetState);
    const view = state.view$.get();

    return (
        <VaultRecoveryScreen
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
