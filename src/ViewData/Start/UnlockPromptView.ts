/** What the unlock gate shows for the current biometric and password state. */
export class UnlockPromptView {
    public constructor(
        public readonly isPasswordFieldVisible: boolean,
        public readonly isBiometricPrimary: boolean,
        public readonly primaryLabel: string,
        public readonly hasPasswordLink: boolean,
    ) {}
}
