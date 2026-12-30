import { observer } from '@legendapp/state/react';
import type React from 'react';
import { GlobalActivityBar } from '@/Components/Feedback/GlobalActivityBar';
import { Container } from '@/Core/Container';
import { GlobalActivityStatus } from '@/ViewModel/Activity/GlobalActivityStatus';

/** Root overlay: reads the global activity store and renders the activity bar. */
export const ActivityBar = observer(function ActivityBar(): React.JSX.Element {
    const { status, message, icon } = Container.get(GlobalActivityStatus).readFromStore();

    return <GlobalActivityBar status={status} message={message} icon={icon} />;
});
