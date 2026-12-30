/**
 * Global app language: single source of truth for locale (device/OS only).
 * Singleton managed by the Container; constructor sets locale from device on first resolution. No React providers; screens call useLocalization().
 */

import { getLocales as getOsLocales } from 'expo-localization';
import { Container } from '@/Core/Container';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import type { Locales, TranslationFunctions, Translations } from './i18n-types';
import { en } from './translations/en';
import { fr } from './translations/fr';

const INITIAL_DICTIONARIES: Record<Locales, Translations> = {
    en: en as Translations,
    fr: fr as Translations,
};

export interface UseLocalizationReturn {
    locale: Locales;
    /** Translation functions; at call site use as LL (e.g. LL.onboarding.aboutYou()). */
    LL: TranslationFunctions;
}

export class Localization {
    public static readonly DEFAULT_LOCALE: Locales = 'en';

    public static readonly SUPPORTED_LOCALES: Locales[] = ['en', 'fr'];

    private static readonly dictionaries: Record<Locales, Translations> = INITIAL_DICTIONARIES;

    private static readonly translationCache: Partial<Record<Locales, TranslationFunctions>> =
        Localization.createEmptyTranslationCache();

    private readonly locale: Locales = Localization.DEFAULT_LOCALE;

    public constructor() {
        this.locale = this.getDeviceLocale();
        // The date-time wording (encounter sheet titles, timestamps) follows the app locale
        dayjs.locale(this.locale);
    }

    public getDeviceLocale(): Locales {
        try {
            const locales = Localization.getLocales();
            // Prefer the first resolved locale from the OS
            if (locales && locales.length > 0) {
                const first = locales[0];
                const languageCode = first.languageCode ?? first.languageTag?.split('-')[0] ?? 'en';
                if (Localization.isLocale(languageCode)) {
                    return languageCode;
                }
            }
            // Fallback to the global locale string if needed
            const fallbackTag = (Localization as { locale?: string }).locale;
            if (fallbackTag) {
                const base = fallbackTag.split('-')[0];
                if (Localization.isLocale(base)) {
                    return base;
                }
            }
        } catch {
            // ignore and fall through to default
        }
        return Localization.DEFAULT_LOCALE;
    }

    public getLocale(): Locales {
        return this.locale;
    }

    public getTranslationFunctions(locale: Locales): TranslationFunctions {
        const effectiveLocale = Localization.isLocale(locale) ? locale : Localization.DEFAULT_LOCALE;
        const cached = Localization.translationCache[effectiveLocale];
        if (cached) {
            return cached;
        }
        const translations = Localization.dictionaries[effectiveLocale] ?? Localization.dictionaries.en;
        const built = Localization.buildTranslationFunctions(translations);
        Localization.translationCache[effectiveLocale] = built;
        return built;
    }

    private static buildTranslationFunctions(translations: Translations): TranslationFunctions {
        const result = Localization.createEmptyTranslationFunctions();

        const buildNested = (source: Record<string, unknown>, target: Record<string, unknown>): void => {
            for (const key of Object.keys(source)) {
                const value = source[key];
                if (typeof value === 'string') {
                    target[key] = (params?: Record<string, unknown>) => Localization.interpolate(value, params);
                } else if (typeof value === 'object' && value !== null) {
                    // Create nested object
                    target[key] = {};
                    buildNested(value as Record<string, unknown>, target[key] as Record<string, unknown>);
                }
                // Note: functions in translations are not expected
            }
        };

        buildNested(translations as unknown as Record<string, unknown>, result as unknown as Record<string, unknown>);
        return result;
    }

    private static createEmptyTranslationCache(): Partial<Record<Locales, TranslationFunctions>> {
        return {};
    }

    private static createEmptyTranslationFunctions(): TranslationFunctions {
        return {} as TranslationFunctions;
    }

    private static interpolate(template: string, params?: Record<string, unknown>): string {
        if (!params) {
            return template;
        }
        return template.replaceAll(/\{(\w+)\}/g, (_match, key: string) => {
            const value = params[key];
            return value === undefined || value === null ? '' : String(value);
        });
    }

    private static isLocale(s: string): s is Locales {
        return Localization.SUPPORTED_LOCALES.includes(s as Locales);
    }

    /** The device/OS locales in preference order; the supported pair as fallback. */
    private static getLocales(): Array<{ languageCode?: string; languageTag?: string }> {
        try {
            const locales = getOsLocales();
            if (locales.length > 0) {
                return locales.map((locale) => ({
                    languageCode: locale.languageCode ?? undefined,
                    languageTag: locale.languageTag ?? undefined,
                }));
            }
        } catch {
            // fall through to the supported pair
        }

        return [
            { languageCode: 'en', languageTag: 'en-US' },
            { languageCode: 'fr', languageTag: 'fr-FR' },
        ];
    }

    /**
     * Returns the translation functions for the current locale.
     */
    public getLL(): TranslationFunctions {
        return this.getTranslationFunctions(this.locale);
    }
}

Container.register(Localization, () => new Localization());

/**
 * React hook: current locale and translation functions (returned as LL for usage: LL.onboarding.aboutYou()).
 */
export function useLocalization(): UseLocalizationReturn {
    const localization = Container.get(Localization);
    const locale = localization.getLocale();
    const LL = localization.getTranslationFunctions(locale);
    return { locale, LL };
}
