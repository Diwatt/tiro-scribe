export enum NotificationKind {
    Success = 'success',
    Error = 'error',
}

/** Snackbar message shown at the bottom of the dev console. */
export class ConsoleNotification {
    public constructor(
        public readonly message: string,
        public readonly kind: NotificationKind,
    ) {}
}
