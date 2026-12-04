/**
 * Recovery route – explicit path for an orphaned vault (database without
 * keyfile, or keyfile without database): proposes the reset instead of
 * failing the boot (Expo Router). Logic lives in
 * src/State/Start/OrphanVaultResetState.ts.
 */

import type React from 'react';
import { VaultRecoveryScreen } from '@/Screen';

export default function RecoveryRoute(): React.JSX.Element {
    return <VaultRecoveryScreen />;
}
