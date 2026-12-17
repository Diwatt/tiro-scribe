/**
 * Queue screen – the encounters waiting for their background transcription.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { QueueDisplay } from '@/Screen/Display';
import { QueueScreen } from '@/Screen/Encounter/Queue/QueueScreen';
import { QueueState } from '@/State/QueueState';

function QueueRoute(): React.JSX.Element {
    const display = Container.get(QueueDisplay);
    const snapshot = Container.get(QueueState).snapshot$.get();

    return (
        <QueueScreen
            isCharging={snapshot.isCharging}
            isWaitingForRetry={snapshot.isWaitingForRetry}
            nbQueuedEncounters={snapshot.getNbQueuedEncounters()}
            overallProgress={snapshot.getOverallRatio()}
            current={snapshot.running === null ? undefined : display.getRunningEncounterOf(snapshot.running)}
            next={display.getWaitingEncountersOf(snapshot.waiting)}
            onBack={() => Container.get(AppRouter).back()}
        />
    );
}

export default observer(QueueRoute);
