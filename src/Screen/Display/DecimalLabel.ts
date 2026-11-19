/** Locale-aware number labels for measures (decimal comma in French). */
export class DecimalLabel {
    public static format(value: number, locale: string, fractionDigits = 0): string {
        return new Intl.NumberFormat(locale, {
            minimumFractionDigits: fractionDigits,
            maximumFractionDigits: fractionDigits,
        }).format(value);
    }

    public static formatSeconds(durationMs: number, locale: string): string {
        return DecimalLabel.format(durationMs / 1000, locale, 1);
    }
}
