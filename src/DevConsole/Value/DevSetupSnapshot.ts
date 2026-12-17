/** How much of the therapist voice enrollment is on the device. */
export enum DevTherapistEnrollmentStatus {
    Absent = 'absent',
    Close = 'close',
    CloseFar = 'close+far',
}

/** The Setup banner's state: enrollment coverage, encounter count and synthetic microphone. */
export class DevSetupSnapshot {
    public constructor(
        public readonly therapistStatus: DevTherapistEnrollmentStatus = DevTherapistEnrollmentStatus.Absent,
        public readonly nbEncounters: number = 0,
        public readonly syntheticSummary: string | null = null,
        public readonly error: string | null = null,
    ) {}
}
