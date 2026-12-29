import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { ScenarioGuest, ScenarioIngestProgress, ScenarioPack, ScenarioSession } from '@/Scenario';
import { ScenarioGuestReading } from './Value/ScenarioGuestReading';
import { ScenarioLoaderView } from './Value/ScenarioLoaderView';
import { ScenarioProgressReading } from './Value/ScenarioProgressReading';
import { ScenarioRunPhase } from './Value/ScenarioRunPhase';
import { ScenarioTherapistReading } from './Value/ScenarioTherapistReading';

/**
 * ScenarioFormatter - the wording of the scenario pack loader: the missing
 * pack notice with the adb command, one row per guest with its session span
 * and remaining count, the practitioner enrollment line and the live progress
 * of the session the pipeline is working on.
 */
export class ScenarioFormatter {
    private static readonly SECONDS_PAD = 2;

    public constructor(private readonly localization: Localization) {}

    public getMissingPackView(directory: string | null, failureMessage: string | null = null): ScenarioLoaderView {
        const LL = this.translationFunctions();
        const directoryLabel = directory ?? '';

        return new ScenarioLoaderView(
            LL.scenario.title(),
            LL.scenario.subtitle(),
            LL.scenario.note(),
            LL.scenario.missingPackTitle(),
            LL.scenario.missingPackBody({ directory: directoryLabel }),
            LL.scenario.installCommand({ directory: directoryLabel }),
            [],
            null,
            null,
            null,
            null,
            null,
            failureMessage === null ? null : LL.scenario.failure({ message: failureMessage }),
            LL.scenario.reload(),
            false,
        );
    }

    public getPackView(
        directory: string | null,
        pack: ScenarioPack,
        ingestedSessionIds: ReadonlySet<string>,
        isTherapistEnrolled: boolean,
        phase: ScenarioRunPhase,
        progress: ScenarioProgressReading | null,
        failureMessage: string | null,
    ): ScenarioLoaderView {
        const LL = this.translationFunctions();
        const isRunning = phase === ScenarioRunPhase.Running;
        const hasPendingSession = pack.guests.some((guest) =>
            guest.sessions.some((session) => !ingestedSessionIds.has(session.id)),
        );

        return new ScenarioLoaderView(
            LL.scenario.title(),
            LL.scenario.subtitle(),
            LL.scenario.note(),
            null,
            null,
            LL.scenario.installCommand({ directory: directory ?? '' }),
            pack.guests.map((guest) => this.getGuestReading(guest, ingestedSessionIds, LL)),
            hasPendingSession ? LL.scenario.ingestAll() : null,
            this.getTherapistReading(pack, isTherapistEnrolled, LL),
            progress,
            this.getPauseActionLabel(phase, LL),
            this.getNoticeLabel(phase, LL),
            failureMessage === null ? null : LL.scenario.failure({ message: failureMessage }),
            LL.scenario.reload(),
            isRunning,
        );
    }

    public getProgressReading(progress: ScenarioIngestProgress): ScenarioProgressReading {
        const LL = this.translationFunctions();
        const stepName = this.getStepName(progress.stepKey, LL);

        return new ScenarioProgressReading(
            LL.scenario.progressSession({
                guest: progress.guest.label,
                index: progress.sessionIndex,
                total: progress.nbSessions,
            }),
            stepName === null ? null : LL.scenario.progressStep({ step: stepName }),
            LL.scenario.progressElapsed({ elapsed: this.getElapsedLabel(progress.elapsedMs) }),
        );
    }

    private static getOrderedSessions(guest: ScenarioGuest): readonly ScenarioSession[] {
        return [...guest.sessions].sort(
            (first, second) => first.recordedAt.valueOf() - second.recordedAt.valueOf(),
        );
    }

    private getDateLabel(recordedAt: Dayjs): string {
        return recordedAt.local().format(this.translationFunctions().patientList.dateFormat());
    }

    private getElapsedLabel(elapsedMs: number): string {
        const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;

        return `${String(minutes).padStart(ScenarioFormatter.SECONDS_PAD, '0')}:${String(seconds).padStart(
            ScenarioFormatter.SECONDS_PAD,
            '0',
        )}`;
    }

    private getGuestDetail(guest: ScenarioGuest, LL: TranslationFunctions): string {
        const sessions = ScenarioFormatter.getOrderedSessions(guest);
        const first = sessions[0] as ScenarioSession;
        const last = sessions[sessions.length - 1] as ScenarioSession;
        if (sessions.length === 1) {
            return LL.scenario.guestSessionsOne({ date: this.getDateLabel(first.recordedAt) });
        }

        return LL.scenario.guestSessionsMany({
            count: sessions.length,
            first: this.getDateLabel(first.recordedAt),
            last: this.getDateLabel(last.recordedAt),
        });
    }

    private getGuestReading(
        guest: ScenarioGuest,
        ingestedSessionIds: ReadonlySet<string>,
        LL: TranslationFunctions,
    ): ScenarioGuestReading {
        const nbIngested = guest.sessions.filter((session) => ingestedSessionIds.has(session.id)).length;
        const nbRemaining = guest.sessions.length - nbIngested;
        let actionLabel = LL.scenario.ingestGuest({ count: nbRemaining });
        if (nbRemaining === 0) {
            actionLabel = LL.scenario.guestDone();
        } else if (nbRemaining === 1) {
            actionLabel = LL.scenario.ingestGuestOne();
        }

        return new ScenarioGuestReading(
            guest.id,
            guest.label,
            this.getGuestDetail(guest, LL),
            actionLabel,
            nbRemaining === 0,
        );
    }

    private getNoticeLabel(phase: ScenarioRunPhase, LL: TranslationFunctions): string | null {
        if (phase === ScenarioRunPhase.Paused) {
            return LL.scenario.pausedNotice();
        }
        if (phase === ScenarioRunPhase.Done) {
            return LL.scenario.doneNotice();
        }

        return null;
    }

    private getPauseActionLabel(phase: ScenarioRunPhase, LL: TranslationFunctions): string | null {
        if (phase === ScenarioRunPhase.Running) {
            return LL.scenario.pause();
        }
        if (phase === ScenarioRunPhase.Paused) {
            return LL.scenario.resume();
        }

        return null;
    }

    private getStepName(stepKey: StepKey | null, LL: TranslationFunctions): string | null {
        if (stepKey === null) {
            return null;
        }
        const steps = LL.scenario.steps;
        switch (stepKey) {
            case StepKey.Record:
                return steps.record();
            case StepKey.Vad:
                return steps.vad();
            case StepKey.Segmenting:
                return steps.segmenting();
            case StepKey.Asr:
                return steps.asr();
            case StepKey.SpeakerAttribution:
                return steps.speakerAttribution();
            case StepKey.Prosody:
                return steps.prosody();
            case StepKey.EmbeddingIndex:
                return steps.embeddingIndex();
            case StepKey.EncounterSummary:
                return steps.encounterSummary();
            case StepKey.Diarize:
                return steps.diarize();
            case StepKey.Speakers:
                return steps.speakers();
        }
    }

    private getTherapistReading(
        pack: ScenarioPack,
        isTherapistEnrolled: boolean,
        LL: TranslationFunctions,
    ): ScenarioTherapistReading | null {
        if (pack.practitionerSample === null) {
            return null;
        }

        return new ScenarioTherapistReading(
            isTherapistEnrolled ? LL.scenario.therapistEnrolled() : LL.scenario.therapistNotEnrolled(),
            isTherapistEnrolled ? null : LL.scenario.enrollTherapist(),
        );
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(ScenarioFormatter, () => new ScenarioFormatter(Container.get(Localization)));
