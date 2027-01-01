import type { BackgroundLeaseCoordinator } from '../../Background/BackgroundLeaseCoordinator';
import type { BackgroundLeaseJournal } from '../../Background/BackgroundLeaseJournal';
import type { Clock } from '../../Clock';

/**
 * BackgroundGrantAccounting - what the lifecycle accounts the granted
 * background periods with: the coordinator announcing their open and close,
 * the clock dating them and the journal recording their report.
 */
export class BackgroundGrantAccounting {
    public constructor(
        public readonly leaseCoordinator: BackgroundLeaseCoordinator,
        public readonly clock: Clock,
        public readonly leaseJournal: BackgroundLeaseJournal,
    ) {}
}
