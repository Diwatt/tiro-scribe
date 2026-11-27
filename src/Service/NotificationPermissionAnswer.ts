/** The answer to a posting-notification request: granted, or refused -
 * a refusal and a platform without the dialog land in the same bucket:
 * the background service runs anyway, only the notification stays hidden. */
export enum NotificationPermissionAnswer {
    Granted = 'granted',
    Refused = 'refused',
}

/** The platform side of the posting-notification permission: eligibility
 * plus one system-dialog request. Metro resolves the implementation
 * through the NotificationPermissionPort.android / .ios files. */
export interface NotificationPermissionPort {
    readonly isEligible: boolean;
    request(): Promise<NotificationPermissionAnswer>;
}
