/** The settings tab's view: the profile card, the row values and the
 * scenario entry flag. */
export class SettingsView {
    public constructor(
        public readonly initials: string,
        public readonly profileDetail: string,
        public readonly securityValue: string,
        public readonly storageValue: string,
        public readonly processingValue: string,
        public readonly isScenarioEnabled: boolean,
    ) {}
}
