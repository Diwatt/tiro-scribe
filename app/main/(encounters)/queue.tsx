import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { QueueScreen } from '@/Screen/Encounter/Queue/QueueScreen';
import { QueueScreenState } from '@/ViewModel/Queue/QueueScreenState';

/**
 * Queue screen – the encounters waiting for their background transcription.
 */
function QueueRoute(): React.JSX.Element {
    const state = Container.get(QueueScreenState);
    const view = state.view$.get();

    return (
        <QueueScreen
            status={view.status}
            nbQueuedEncounters={view.nbQueuedEncounters}
            overallProgress={view.overallProgress}
            current={view.current ?? undefined}
            next={view.next}
            onBack={() => state.goBack()}
            onOpenCurrent={view.current === null ? undefined : () => state.openCurrent()}
            onReadCurrent={view.current === null ? undefined : () => state.openCurrent()}
            onOpenEncounter={(encounterUuid) => state.openEncounter(encounterUuid)}
        />
    );
}

export default observer(QueueRoute);
