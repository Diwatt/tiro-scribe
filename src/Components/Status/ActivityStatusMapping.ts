import { ActivityStatus } from '@/Entity';
import { StatusState } from './StatusState';

/** Maps the global activity bar status onto the shared status state colours. */
export class ActivityStatusMapping {
    private static readonly STATES: Readonly<Record<ActivityStatus, StatusState>> = {
        [ActivityStatus.Ready]: StatusState.Ready,
        [ActivityStatus.Pending]: StatusState.Processing,
        [ActivityStatus.Success]: StatusState.Ready,
        [ActivityStatus.Warning]: StatusState.Warning,
        [ActivityStatus.Error]: StatusState.Error,
    };

    public static get(status: ActivityStatus): StatusState {
        return ActivityStatusMapping.STATES[status];
    }
}
