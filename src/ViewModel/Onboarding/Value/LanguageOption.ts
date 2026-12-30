/** A selectable encounter language: ISO code and display label. */
export class LanguageOption {
    public constructor(
        public readonly code: string,
        public readonly label: string,
    ) {}
}
