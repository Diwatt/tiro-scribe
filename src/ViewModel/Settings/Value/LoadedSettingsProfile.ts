/** The therapist profile as the settings pages read it: the working name,
 * the account email and the working language tag. */
export class LoadedSettingsProfile {
    public constructor(
        public readonly name: string | null,
        public readonly email: string,
        public readonly languageTag: string,
    ) {}
}
