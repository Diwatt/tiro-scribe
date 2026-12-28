import { Container } from '@/Core/Container';
import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { StorageFootprint } from '@/Service/StorageFootprint';
import { PaperInk } from '@/theme/PaperInk';
import { DecimalLabel } from './DecimalLabel';
import { PracticeLanguage, type PracticeLanguageCode } from './PracticeLanguage';
import { StorageShare } from './StorageShare';

/**
 * SettingsFormatter - the settings wording: therapist initials and profile line,
 * the configured unlock method, and disk sizes in the locale's units.
 */
export class SettingsFormatter {
    /** Decimal units, as the phone's own storage screen counts them. */
    public static readonly BYTES_PER_MEGABYTE = 1_000_000;
    public static readonly MAX_INITIALS = 2;
    public static readonly MEGABYTES_PER_GIGABYTE = 1_000;
    public static readonly PERCENT_MAX = 100;
    public static readonly PROFILE_DETAIL_SEPARATOR = ' · ';

    public constructor(private readonly localization: Localization) {}

    public getInitialsOf(name: string | null): string {
        const words = (name ?? '').trim().split(/\s+/).filter((word) => word.length > 0);

        return words
            .slice(0, SettingsFormatter.MAX_INITIALS)
            .map((word) => word.charAt(0).toUpperCase())
            .join('');
    }

    /** The language's name in the app locale; an undeclared tag reads as itself. */
    public getLanguageLabelOf(languageTag: string): string {
        if (!SettingsFormatter.isPracticeLanguage(languageTag)) {
            return languageTag;
        }

        return this.translationFunctions().languageName[languageTag]();
    }

    /** The selected transcription timing as the settings row displays it. */
    public getProcessingLabelOf(timing: TranscriptionTiming): string {
        const processingPage = this.translationFunctions().processingPage;
        switch (timing) {
            case TranscriptionTiming.Charging:
                return processingPage.charging();
            case TranscriptionTiming.ChargingAtNight:
                return processingPage.night();
            case TranscriptionTiming.AsSoonAsPossible:
                return processingPage.asap();
        }
    }

    /** The 0-1 ratio the progress bar expects from a 0-100 percentage. */
    public getProgressRatioOf(percent: number): number {
        return percent / SettingsFormatter.PERCENT_MAX;
    }

    public getProfileDetailOf(email: string, languageTag: string): string {
        return [email, this.getLanguageLabelOf(languageTag)]
            .filter((part) => part.length > 0)
            .join(SettingsFormatter.PROFILE_DETAIL_SEPARATOR);
    }

    public getSecurityLabelOf(hasBiometry: boolean): string {
        const settingsHome = this.translationFunctions().settingsHome;

        return hasBiometry ? settingsHome.securityPasswordAndBiometry() : settingsHome.securityPassword();
    }

    /** The usage bar's slices: models, encrypted audio awaiting its final pass, then the database. */
    public getSharesOf(storageFootprint: StorageFootprint): StorageShare[] {
        const storagePage = this.translationFunctions().storagePage;

        return [
            this.toShare(storagePage.models(), storageFootprint.modelBytes, PaperInk.ACCENT),
            this.toShare(storagePage.pending(), storageFootprint.audioBytes, PaperInk.OCHRE),
            this.toShare(storagePage.transcripts(), storageFootprint.databaseBytes, PaperInk.PROGRESS),
        ];
    }

    /** Megabytes below one gigabyte, gigabytes with one decimal above. */
    public getSizeLabelOf(bytes: number): string {
        const settingsHome = this.translationFunctions().settingsHome;
        const locale = this.localization.getLocale();
        const megabytes = bytes / SettingsFormatter.BYTES_PER_MEGABYTE;
        if (megabytes < SettingsFormatter.MEGABYTES_PER_GIGABYTE) {
            return settingsHome.sizeMegabytes({ size: DecimalLabel.format(megabytes, locale) });
        }

        return settingsHome.sizeGigabytes({
            size: DecimalLabel.format(megabytes / SettingsFormatter.MEGABYTES_PER_GIGABYTE, locale, 1),
        });
    }

    private static isPracticeLanguage(languageTag: string): languageTag is PracticeLanguageCode {
        return (PracticeLanguage.CODES as readonly string[]).includes(languageTag);
    }

    private toShare(label: string, bytes: number, color: string): StorageShare {
        return new StorageShare(label, this.getSizeLabelOf(bytes), bytes / SettingsFormatter.BYTES_PER_MEGABYTE, color);
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(SettingsFormatter, () => new SettingsFormatter(Container.get(Localization)));
