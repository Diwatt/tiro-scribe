import { WaitReason } from '@/Pipeline';
import { EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import { AnalysisStanding } from '@/ViewModel/Encounter/Sheet/Value/AnalysisStanding';
import { PassStanding } from '@/ViewModel/Encounter/Sheet/Value/PassStanding';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { Encounter, RecoveryStatus } from '@/Entity';
import dayjs from 'dayjs';

const localization = new Localization();
const display = new EncounterHeadingFormatter(localization);

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

const makeStanding = (options: Partial<Record<string, unknown>> = {}): AnalysisStanding =>
    new AnalysisStanding(
        (options.isReadable as boolean) ?? true,
        (options.isVoiceMeasured as boolean) ?? true,
        (options.isSummaryWritten as boolean) ?? true,
        (options.isAudioDestroyed as boolean) ?? false,
        (options.needsVoiceConfirmation as boolean) ?? false,
        (options.hasSpeech as boolean) ?? true,
        new PassStanding(
            (options.summaryJob as EncounterSummaryJobState) ?? EncounterSummaryJobState.Missing,
            (options.waitReason as WaitReason | null) ?? null,
            (options.isCharging as boolean) ?? false,
            (options.progress as PassStanding['progress']) ?? null,
        ),
    );

describe('EncounterHeadingFormatter', () => {
    describe('getDeviceTag', () => {
        it('reads transcribed on device only while the audio is still there', () => {
            expect(display.getDeviceTag(makeStanding({ isAudioDestroyed: false }))).toBe(
                localized((translation) => translation.encounterScreen.processedOnDevice()),
            );
        });

        it('adds the audio destruction once it is verified', () => {
            expect(display.getDeviceTag(makeStanding({ isAudioDestroyed: true }))).toBe(
                `${localized((translation) => translation.encounterScreen.processedOnDevice())} · ${localized((translation) => translation.encounterScreen.audioDestroyed())}`,
            );
        });
    });

    it('formats a stored UTC dayjs in the reader local clock, not raw UTC', () => {
        const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');
        // Derived from the runner's clock: no fixed timezone, yet raw UTC leaks off-UTC.
        const expectedLocalTime = createdAt.local().format('HH:mm');

        expect(display.getTitle(createdAt)).toContain(expectedLocalTime);
    });

    it('titles the encounter sheet from the encounter creation date and duration read from the locale', () => {
        expect(display.getTitle(makeEncounter().getCreatedAt())).toBe(
            makeEncounter().getCreatedAt().local().format('dddd D MMM · HH:mm'),
        );
        expect(display.getDuration(3_120_000)).toBe('52 min');
    });

    it('abbreviates the month in the French title format', () => {
        const french = localization.getTranslationFunctions('fr');

        expect(french.encounterScreen.titleFormat()).toBe('dddd D MMM · HH:mm');
    });

    it('surfaces the neutral recovery notice on an interrupted capture', () => {
        expect(display.getRecoveryNotice(RecoveryStatus.Interrupted)).toBe(
            localized((translation) => translation.encounterScreen.recoveredRecordingNotice()),
        );
    });

    it('a clean ending carries no recovery notice', () => {
        expect(display.getRecoveryNotice(null)).toBeNull();
    });

    it('formats the encounter sheet rank caption from the locale', () => {
        expect(display.getRank(3)).toBe(localized((translation) => translation.encounter.nth({ rank: 3 })));
    });

    it('capitalises the first letter only', () => {
        expect(EncounterHeadingFormatter.capitalizeFirst('mercredi 4 nov.')).toBe('Mercredi 4 nov.');
        expect(EncounterHeadingFormatter.capitalizeFirst('')).toBe('');
    });

    it('cumulates in minutes under one hour, then in hours', () => {
        expect(display.getTotalDuration(3_120_000)).toBe('52 min');
        expect(display.getTotalDuration(36_480_000)).toBe(
            localized((translation) => translation.encounterScreen.durationHours({ hours: 10, minutes: '08' })),
        );
    });
});
