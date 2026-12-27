/**
 * Recovery route – explicit path for an interrupted vault setup or a vault that
 * will not open: binds the recovery state to its screen (Expo Router). Logic
 * lives in src/State/Start/OrphanVaultResetState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { VaultRecoveryScreen } from '@/Screen';
import { OrphanVaultResetState } from '@/State/Start/OrphanVaultResetState';
import { VaultRecoveryCause } from '@/State/Start/VaultRecoveryCause';

const RecoveryRoute = observer(function RecoveryRoute(): React.JSX.Element {
    const state = Container.get(OrphanVaultResetState);
    const cause = state.cause.get() ?? VaultRecoveryCause.InterruptedSetup;

    return (
        <VaultRecoveryScreen
            cause={cause}
            isAwaitingConfirmation={state.isAwaitingResetConfirmation.get()}
            isBusy={state.isBusy.get()}
            error={state.error.get() ?? null}
            onRetry={() => void state.retry()}
            onProposeReset={() => state.proposeReset()}
            onCancelReset={() => state.cancelReset()}
            onConfirmReset={() => void state.resetVault()}
        />
    );
});

export default RecoveryRoute;
