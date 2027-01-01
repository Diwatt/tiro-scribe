import type { SystemDeviceStateReader } from '../../DeviceState/SystemDeviceStateReader';
import type { Policy } from '../Pace/Policy';
import type { Scheduler } from '../Postponement/Scheduler';
import type { Reserver } from '../Resource/Reserver';

/**
 * JobAdmission - what turns a job request into a permission: the device reading
 * the throttle trusts, the pace policy it warrants, the postponement scheduler
 * that names the wait and the reserver that readies the granted models.
 */
export class JobAdmission {
    public constructor(
        public readonly deviceStateReader: SystemDeviceStateReader,
        public readonly pacePolicy: Policy,
        public readonly postponementScheduler: Scheduler,
        public readonly resourceReserver: Reserver,
    ) {}
}
