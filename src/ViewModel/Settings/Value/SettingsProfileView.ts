/** The profile page's view: the working language label and the account email. */
export class SettingsProfileView {
    public constructor(
        public readonly language: string,
        public readonly email: string,
    ) {}
}
