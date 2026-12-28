/** The master-password gauge reading: progress between 0 and 1 plus its localized label. */
export class PasswordStrengthReading {
    public constructor(
        public readonly progress: number,
        public readonly label: string,
    ) {}
}
