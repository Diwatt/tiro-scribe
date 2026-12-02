import type { TextStyle } from 'react-native';

/**
 * IBM Plex typefaces loaded at runtime: each weight is its own family, so a style's `fontWeight` is turned into the
 * matching family name (Android ignores `fontWeight` on runtime-loaded fonts). Tabular numbers use Plex Mono.
 */
export class Typeface {
    public static readonly MONO_PREFIX = 'IBMPlexMono_';
    public static readonly SANS_PREFIX = 'IBMPlexSans_';
    public static readonly TABULAR_NUMS = 'tabular-nums';

    public static getFamily(weight: TextStyle['fontWeight'], isMono: boolean, isItalic: boolean): string {
        const prefix = isMono ? Typeface.MONO_PREFIX : Typeface.SANS_PREFIX;
        const italic = isItalic && !isMono ? '_Italic' : '';

        return prefix + Typeface.getWeightSuffix(weight) + italic;
    }

    public static resolve(style: TextStyle | undefined): TextStyle {
        if (style?.fontFamily !== undefined) {
            return style;
        }
        const isMono = style?.fontVariant?.includes(Typeface.TABULAR_NUMS) ?? false;
        const fontFamily = Typeface.getFamily(style?.fontWeight, isMono, style?.fontStyle === 'italic');

        return { ...style, fontFamily, fontWeight: undefined, fontStyle: undefined };
    }

    private static getWeightSuffix(weight: TextStyle['fontWeight']): string {
        switch (String(weight ?? 'normal')) {
            case '100':
            case '200':
            case '300':
            case 'ultralight':
            case 'thin':
            case 'light':
                return '300Light';
            case '500':
            case 'medium':
                return '500Medium';
            case '600':
            case 'semibold':
                return '600SemiBold';
            case '700':
            case '800':
            case '900':
            case 'bold':
            case 'heavy':
            case 'black':
                return '700Bold';
            default:
                return '400Regular';
        }
    }
}
