/**
 * Kit code route – enters the recovery code printed on the kit (Expo Router).
 * Logic lives in src/ViewModel/Start/KitRecovery/KitRecoveryState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { KitCodeScreen } from '@/Screen';
import { KitRecoveryState } from '@/ViewModel/Start/KitRecovery/KitRecoveryState';

const KitCodeRoute = observer(function KitCodeRoute(): React.JSX.Element {
    const state = Container.get(KitRecoveryState);
    const view = state.codeView$.get();

    useEffect(() => {
        state.reset();

        return () => state.clearCodeEntry();
    }, [state]);

    return (
        <KitCodeScreen
            code={view.code}
            codeGroups={view.codeGroups}
            isCodeValid={view.isCodeValid}
            result={view.result}
            onCodeChange={(value) => state.setCode(value)}
            onContinue={() => void state.verifyCode()}
            onBack={() => state.retryPassword()}
            onOpenMissing={() => state.openMissing()}
        />
    );
});

export default KitCodeRoute;
