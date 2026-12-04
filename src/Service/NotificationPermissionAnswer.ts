/** The answer to a posting-notification request: granted, or refused -
 * a refusal and a platform without the dialog land in the same bucket:
 * the background service runs anyway, only the notification stays hidden. */
export enum NotificationPermissionAnswer {
    Granted = 'granted',
    Refused = 'refused',
}
