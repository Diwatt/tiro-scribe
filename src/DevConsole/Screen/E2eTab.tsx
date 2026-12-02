import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import type { E2eScenario } from '../E2e/E2eScenario';
import { E2eScenarioState } from '../State/E2eScenarioState';
import { E2eScenarioCard } from './E2eScenarioCard';

export const E2eTab = observer(function E2eTab(): React.JSX.Element {
    const e2eScenario = Container.get(E2eScenarioState);
    const e2eSnapshot = e2eScenario.state$.get();

    return (
        <E2eScenarioCard
            isRunning={e2eScenario.isRunning()}
            runningScenario={e2eSnapshot.runningScenario}
            reports={e2eSnapshot.reports}
            onRun={(scenario: E2eScenario) => {
                e2eScenario.run(scenario);
            }}
        />
    );
});
