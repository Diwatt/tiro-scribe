/**
 * Kit code route – enters the recovery code printed on the kit (Expo Router).
 * Logic lives in src/State/Start/KitRecoveryState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { KitCodeScreen } from '@/Screen';
import { KitRecoveryState } from '@/State/Start/KitRecoveryState';

const KitCodeRoute = observer(function KitCodeRoute(): React.JSX.Element {
    const state = Container.get(KitRecoveryState);

    useEffect(() => {
        state.reset();

        return () => state.clearCodeEntry();
    }, [state]);

    return (
        <KitCodeScreen
            code={state.code.get()}
            result={state.codeResult.get()}
            onCodeChange={(value) => state.setCode(value)}
            onContinue={() => void state.verifyCode()}
            onOpenMissing={() => state.openMissing()}
        />
    );
});

export default KitCodeRoute;
