/** One recurring theme: how many encounters mention it, and one bar per encounter from 0 to 1. */
export class ThemeView {
    public constructor(
        public readonly name: string,
        public readonly countLabel: string,
        public readonly accessibilityLabel: string,
        public readonly bars: readonly number[],
    ) {}
}
