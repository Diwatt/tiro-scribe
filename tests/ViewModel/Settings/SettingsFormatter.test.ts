import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { StorageFootprint } from '@/Service/Value/StorageFootprint';
import { PaperInk } from '@/theme/PaperInk';

const localization = new Localization();
const display = new SettingsFormatter(localization);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

describe('SettingsFormatter', () => {
    it('takes the first letter of the first two words as initials', () => {
        expect(display.getInitials('  marie claire Dupont ')).toBe('MC');
    });

    it('has no initials without a name', () => {
        expect(display.getInitials(null)).toBe('');
    });

    it('names a practice language in the app locale', () => {
        expect(display.getLanguageLabel('fr')).toBe(localized((translation) => translation.languageName.fr()));
    });

    it('keeps an undeclared language tag as is', () => {
        expect(display.getLanguageLabel('pt-BR')).toBe('pt-BR');
    });

    it('joins language and email in the profile detail', () => {
        const language = localized((translation) => translation.languageName.en());

        expect(display.getProfileDetail('v@tiro.dev', 'en')).toBe(`${language} · v@tiro.dev`);
    });

    it('drops an empty email from the profile detail', () => {
        expect(display.getProfileDetail('', 'en')).toBe(localized((translation) => translation.languageName.en()));
    });

    it('names the master password alone without a biometry slot', () => {
        expect(display.getSecurityLabel(false)).toBe(
            localized((translation) => translation.settingsHome.securityPassword()),
        );
    });

    it('names the master password and Face ID with a biometry slot', () => {
        expect(display.getSecurityLabel(true)).toBe(
            localized((translation) => translation.settingsHome.securityPasswordAndBiometry()),
        );
    });

    it('names the charging timing', () => {
        expect(display.getProcessingLabel(TranscriptionTiming.Charging)).toBe(
            localized((translation) => translation.processingPage.charging()),
        );
    });

    it('names the charging-at-night timing', () => {
        expect(display.getProcessingLabel(TranscriptionTiming.ChargingAtNight)).toBe(
            localized((translation) => translation.processingPage.night()),
        );
    });

    it('names the as-soon-as-possible timing', () => {
        expect(display.getProcessingLabel(TranscriptionTiming.AsSoonAsPossible)).toBe(
            localized((translation) => translation.processingPage.asap()),
        );
    });

    it('converts a percentage into the progress bar ratio', () => {
        expect(display.getProgressRatio(42)).toBe(0.42);
        expect(display.getProgressRatio(100)).toBe(1);
    });

    it('labels a download percent rounded to the whole percent', () => {
        expect(display.getPercentLabel(41.6)).toBe('42 %');
    });

    it('keeps a whole percentage unchanged', () => {
        expect(display.getPercentLabel(100)).toBe('100 %');
    });

    it('labels a size below one gigabyte in megabytes', () => {
        expect(display.getSizeLabel(42_400_000)).toBe(
            localized((translation) => translation.settingsHome.sizeMegabytes({ size: '42' })),
        );
    });

    it('labels a size from one gigabyte up in gigabytes with one decimal', () => {
        const expected = localized((translation) =>
            translation.settingsHome.sizeGigabytes({
                size: new Intl.NumberFormat(localization.getLocale(), {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                }).format(1.5),
            }),
        );

        expect(display.getSizeLabel(1_500_000_000)).toBe(expected);
    });

    it('slices the usage bar into models, encrypted audio and database', () => {
        const shares = display.getShares(new StorageFootprint(3_000_000, 2_000_000, 800_000_000));

        expect(shares.map((share) => share.label)).toEqual([
            localized((translation) => translation.storagePage.models()),
            localized((translation) => translation.storagePage.pending()),
            localized((translation) => translation.storagePage.transcripts()),
        ]);
        expect(shares.map((share) => share.megabytes)).toEqual([800, 3, 2]);
        expect(shares.map((share) => share.color)).toEqual([PaperInk.TEXT_SOFT, PaperInk.OCHRE, PaperInk.PROGRESS]);
    });
});
