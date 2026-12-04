/**
 * NoActiveSubscriptionException - Exception when an expected subscription is missing
 */

import { TiroScribeException } from './TiroScribeException';

export class NoActiveSubscriptionException extends TiroScribeException {
    public constructor() {
        super('No active subscription', 'NO_ACTIVE_SUBSCRIPTION');
        this.name = 'NoActiveSubscriptionException';
    }
}
