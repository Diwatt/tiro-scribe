import type { NotificationPermissionAnswer } from './Value/NotificationPermissionAnswer';

/** The platform side of the posting-notification permission: eligibility
 * plus one system-dialog request. Metro resolves the implementation
 * through the NotificationPermissionRequester.android / .ios files. */
export interface NotificationPermissionRequester {
    readonly isEligible: boolean;
    request(): Promise<NotificationPermissionAnswer>;
}
