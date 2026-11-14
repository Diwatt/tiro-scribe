/**
 * Vault-inaccessible route - the keychain is temporarily unreadable; offers a
 * retry and routes back once it answers (Expo Router). Logic lives in
 * StartupOrchestrator; the screen mirrors the gate routing.
 */

import type React from 'react';
import { VaultInaccessibleScreen } from '@/Screen';

export default function VaultInaccessibleRoute(): React.JSX.Element {
    return <VaultInaccessibleScreen />;
}
