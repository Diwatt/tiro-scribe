import { Container } from '@/Core/Container';
import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import { Localization } from '@/Localization';
import type { StorageFootprint } from '@/Service/Value/StorageFootprint';
import { PaperInk } from '@/theme/PaperInk';
import { PracticeLanguage, type PracticeLanguageCode } from '../Onboarding/Value/PracticeLanguage';
import { DecimalLabel } from '@/Localization';
import { StorageShare } from './Value/StorageShare';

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

    public getInitials(name: string | null): string {
        const words = (name ?? '')
            .trim()
            .split(/\s+/)
            .filter((word) => word.length > 0);

        return words
            .slice(0, SettingsFormatter.MAX_INITIALS)
            .map((word) => word.charAt(0).toUpperCase())
            .join('');
    }

    /** The language's name in the app locale; an undeclared tag reads as itself. */
    public getLanguageLabel(languageTag: string): string {
        if (!SettingsFormatter.isPracticeLanguage(languageTag)) {
            return languageTag;
        }

        return this.localization.getLL().languageName[languageTag]();
    }

    /** The selected transcription timing as the settings row displays it. */
    public getProcessingLabel(timing: TranscriptionTiming): string {
        const processingPage = this.localization.getLL().processingPage;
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
    public getProgressRatio(percent: number): number {
        return percent / SettingsFormatter.PERCENT_MAX;
    }

    /** The whole-percent label a download row shows ('42 %'). */
    public getPercentLabel(percent: number): string {
        return `${Math.round(percent)} %`;
    }

    public getProfileDetail(email: string, languageTag: string): string {
        return [this.getLanguageLabel(languageTag), email]
            .filter((part) => part.length > 0)
            .join(SettingsFormatter.PROFILE_DETAIL_SEPARATOR);
    }

    public getSecurityLabel(hasBiometry: boolean): string {
        const settingsHome = this.localization.getLL().settingsHome;

        return hasBiometry ? settingsHome.securityPasswordAndBiometry() : settingsHome.securityPassword();
    }

    /** The usage bar's slices: models, encrypted audio awaiting its final pass, then the database. */
    public getShares(storageFootprint: StorageFootprint): StorageShare[] {
        const storagePage = this.localization.getLL().storagePage;

        return [
            this.toShare(storagePage.models(), storageFootprint.modelBytes, PaperInk.TEXT_SOFT),
            this.toShare(storagePage.pending(), storageFootprint.audioBytes, PaperInk.OCHRE),
            this.toShare(storagePage.transcripts(), storageFootprint.databaseBytes, PaperInk.PROGRESS),
        ];
    }

    /** Megabytes below one gigabyte, gigabytes with one decimal above. */
    public getSizeLabel(bytes: number): string {
        const settingsHome = this.localization.getLL().settingsHome;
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
        return new StorageShare(label, this.getSizeLabel(bytes), bytes / SettingsFormatter.BYTES_PER_MEGABYTE, color);
    }
}

Container.register(SettingsFormatter, () => new SettingsFormatter(Container.get(Localization)));
