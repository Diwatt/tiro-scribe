/** The security page's view: the biometry toggle and its failure notice. */
export class SecurityView {
    public constructor(
        public readonly isBiometricOn: boolean,
        public readonly error: string | null,
    ) {}
}
