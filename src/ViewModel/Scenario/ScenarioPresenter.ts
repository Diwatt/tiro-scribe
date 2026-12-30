import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { ScenarioGuest, ScenarioIngestProgress, ScenarioPack, ScenarioSession } from '@/Scenario';
import { ScenarioGuestView } from './Value/ScenarioGuestView';
import { ScenarioLoaderView } from './Value/ScenarioLoaderView';
import { ScenarioProgressView } from './Value/ScenarioProgressView';
import { ScenarioRunPhase } from './Value/ScenarioRunPhase';
import { ScenarioTherapistView } from './Value/ScenarioTherapistView';

/**
 * ScenarioPresenter - the wording of the scenario pack loader: the missing
 * pack notice with the adb command, one row per guest with its session span
 * and remaining count, the practitioner enrollment line and the live progress
 * of the session being encrypted.
 */
export class ScenarioPresenter {
    private static readonly SECONDS_PAD = 2;

    public constructor(private readonly localization: Localization) {}

    public getMissingPackView(directory: string | null, failureMessage: string | null = null): ScenarioLoaderView {
        const Ll = this.localization.getLL();
        const directoryLabel = directory ?? '';

        return new ScenarioLoaderView(
            Ll.scenario.title(),
            Ll.scenario.subtitle(),
            Ll.scenario.note(),
            Ll.scenario.missingPackTitle(),
            Ll.scenario.missingPackBody({ directory: directoryLabel }),
            Ll.scenario.installCommand({ directory: directoryLabel }),
            [],
            null,
            null,
            null,
            null,
            null,
            failureMessage === null ? null : Ll.scenario.failure({ message: failureMessage }),
            Ll.scenario.reload(),
            false,
            Ll.scenario.resetData(),
        );
    }

    public getPackView(
        directory: string | null,
        pack: ScenarioPack,
        ingestedSessionIds: ReadonlySet<string>,
        isTherapistEnrolled: boolean,
        phase: ScenarioRunPhase,
        progress: ScenarioProgressView | null,
        failureMessage: string | null,
    ): ScenarioLoaderView {
        const Ll = this.localization.getLL();
        const isRunning = phase === ScenarioRunPhase.Running;
        const hasPendingSession = pack.guests.some((guest) =>
            guest.sessions.some((session) => !ingestedSessionIds.has(session.id)),
        );

        return new ScenarioLoaderView(
            Ll.scenario.title(),
            Ll.scenario.subtitle(),
            Ll.scenario.note(),
            null,
            null,
            Ll.scenario.installCommand({ directory: directory ?? '' }),
            pack.guests.map((guest) => this.getGuestView(guest, ingestedSessionIds, Ll)),
            hasPendingSession ? Ll.scenario.ingestAll() : null,
            this.getTherapistView(pack, isTherapistEnrolled, Ll),
            progress,
            this.getPauseActionLabel(phase, Ll),
            this.getNoticeLabel(phase, Ll),
            failureMessage === null ? null : Ll.scenario.failure({ message: failureMessage }),
            Ll.scenario.reload(),
            isRunning,
            Ll.scenario.resetData(),
        );
    }

    public getProgressView(progress: ScenarioIngestProgress): ScenarioProgressView {
        const Ll = this.localization.getLL();

        return new ScenarioProgressView(
            Ll.scenario.progressSession({
                guest: progress.guest.label,
                index: progress.sessionIndex,
                total: progress.nbSessions,
            }),
            Ll.scenario.progressElapsed({ elapsed: this.getElapsedLabel(progress.elapsedMs) }),
        );
    }

    private static getOrderedSessions(guest: ScenarioGuest): readonly ScenarioSession[] {
        return [...guest.sessions].sort((first, second) => first.recordedAt.valueOf() - second.recordedAt.valueOf());
    }

    private getDateLabel(recordedAt: Dayjs): string {
        return recordedAt.local().format(this.localization.getLL().patientList.dateFormat());
    }

    private getElapsedLabel(elapsedMs: number): string {
        const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;

        return `${String(minutes).padStart(ScenarioPresenter.SECONDS_PAD, '0')}:${String(seconds).padStart(
            ScenarioPresenter.SECONDS_PAD,
            '0',
        )}`;
    }

    private getGuestDetail(guest: ScenarioGuest, Ll: TranslationFunctions): string {
        const sessions = ScenarioPresenter.getOrderedSessions(guest);
        const first = sessions[0] as ScenarioSession;
        const last = sessions[sessions.length - 1] as ScenarioSession;
        if (sessions.length === 1) {
            return Ll.scenario.guestSessionsOne({ date: this.getDateLabel(first.recordedAt) });
        }

        return Ll.scenario.guestSessionsMany({
            count: sessions.length,
            first: this.getDateLabel(first.recordedAt),
            last: this.getDateLabel(last.recordedAt),
        });
    }

    private getGuestView(
        guest: ScenarioGuest,
        ingestedSessionIds: ReadonlySet<string>,
        Ll: TranslationFunctions,
    ): ScenarioGuestView {
        const nbIngested = guest.sessions.filter((session) => ingestedSessionIds.has(session.id)).length;
        const nbRemaining = guest.sessions.length - nbIngested;
        let actionLabel = Ll.scenario.ingestGuest({ count: nbRemaining });
        if (nbRemaining === 0) {
            actionLabel = Ll.scenario.guestDone();
        } else if (nbRemaining === 1) {
            actionLabel = Ll.scenario.ingestGuestOne();
        }

        return new ScenarioGuestView(
            guest.id,
            guest.label,
            this.getGuestDetail(guest, Ll),
            actionLabel,
            nbRemaining === 0,
        );
    }

    private getNoticeLabel(phase: ScenarioRunPhase, Ll: TranslationFunctions): string | null {
        if (phase === ScenarioRunPhase.Paused) {
            return Ll.scenario.pausedNotice();
        }
        if (phase === ScenarioRunPhase.Done) {
            return Ll.scenario.doneNotice();
        }

        return null;
    }

    private getPauseActionLabel(phase: ScenarioRunPhase, Ll: TranslationFunctions): string | null {
        if (phase === ScenarioRunPhase.Running) {
            return Ll.scenario.pause();
        }
        if (phase === ScenarioRunPhase.Paused) {
            return Ll.scenario.resume();
        }

        return null;
    }

    private getTherapistView(
        pack: ScenarioPack,
        isTherapistEnrolled: boolean,
        Ll: TranslationFunctions,
    ): ScenarioTherapistView | null {
        if (pack.practitionerSample === null) {
            return null;
        }

        return new ScenarioTherapistView(
            isTherapistEnrolled ? Ll.scenario.therapistEnrolled() : Ll.scenario.therapistNotEnrolled(),
            isTherapistEnrolled ? null : Ll.scenario.enrollTherapist(),
        );
    }
}

Container.register(ScenarioPresenter, () => new ScenarioPresenter(Container.get(Localization)));
