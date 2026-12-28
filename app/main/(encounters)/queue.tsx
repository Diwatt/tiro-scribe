/**
 * Queue screen – the encounters waiting for their background transcription.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { QueueFormatter } from '@/ViewData';
import { QueueScreen } from '@/Screen/Encounter/Queue/QueueScreen';
import { HomeState } from '@/State/Home/HomeState';
import { QueueState } from '@/State/Queue/QueueState';

function QueueRoute(): React.JSX.Element {
    const display = Container.get(QueueFormatter);
    const snapshot = Container.get(QueueState).snapshot$.get();
    const appRouter = Container.get(AppRouter);
    const runningUuid = snapshot.running?.encounter.getUuid() ?? null;
    const openAnalysis = (encounterUuid: string): void => {
        appRouter.push(`/main/analysis/${encounterUuid}`);
    };

    return (
        <QueueScreen
            status={display.getStatusOf(snapshot, Container.get(HomeState).isCharging.get())}
            isWaitingForRetry={snapshot.isWaitingForRetry()}
            nbQueuedEncounters={snapshot.getNbQueuedEncounters()}
            overallProgress={snapshot.getOverallRatio()}
            current={snapshot.running === null ? undefined : display.getRunningEncounterOf(snapshot.running)}
            next={display.getWaitingEncountersOf(snapshot.waiting)}
            onBack={() => appRouter.back()}
            onOpenCurrent={runningUuid === null ? undefined : () => openAnalysis(runningUuid)}
            onOpenEncounter={openAnalysis}
        />
    );
}

export default observer(QueueRoute);
