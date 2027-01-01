import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { Guest, IngestProgress, Pack, Session } from '@/Scenario';
import { MissingPackView } from './Value/MissingPackView';
import { PackControlView } from './Value/PackControlView';
import { PackHeadingView } from './Value/PackHeadingView';
import type { CurrentPack } from './Value/CurrentPack';
import { ScenarioGuestView } from './Value/ScenarioGuestView';
import { ScenarioPackView } from './Value/ScenarioPackView';
import { ScenarioProgressView } from './Value/ScenarioProgressView';
import { ScenarioRunPhase } from './Value/ScenarioRunPhase';
import { ScenarioTherapistView } from './Value/ScenarioTherapistView';

/**
 * ScenarioPresenter - the wording of the scenario pack loader: the missing
 * pack notice with the adb command, one row per guest with its session span
 * and remaining count, the therapist enrollment line and the live progress
 * of the session being encrypted.
 */
export class ScenarioPresenter {
    private static readonly SECONDS_PAD = 2;

    public constructor(private readonly localization: Localization) {}

    public getMissingPackView(directory: string | null, failureMessage: string | null = null): ScenarioPackView {
        const Ll = this.localization.getLL();
        const directoryLabel = directory ?? '';

        return new ScenarioPackView(
            new PackHeadingView(Ll.scenario.title(), Ll.scenario.subtitle(), Ll.scenario.note()),
            new MissingPackView(
                Ll.scenario.missingPackTitle(),
                Ll.scenario.missingPackBody({ directory: directoryLabel }),
            ),
            Ll.scenario.installCommand({ directory: directoryLabel }),
            [],
            null,
            null,
            new PackControlView(
                false,
                null,
                null,
                null,
                failureMessage === null ? null : Ll.scenario.failure({ message: failureMessage }),
                Ll.scenario.reload(),
                Ll.scenario.resetData(),
            ),
        );
    }

    public getPackView(directory: string | null, currentPack: CurrentPack): ScenarioPackView {
        const Ll = this.localization.getLL();
        const pack = currentPack.pack;
        const phase = currentPack.phase;
        const isRunning = phase === ScenarioRunPhase.Running;
        const hasPendingSession = pack.guests.some((guest) =>
            guest.sessions.some((session) => !currentPack.ingestedSessionIds.has(session.id)),
        );

        return new ScenarioPackView(
            new PackHeadingView(Ll.scenario.title(), Ll.scenario.subtitle(), Ll.scenario.note()),
            MissingPackView.ABSENT,
            Ll.scenario.installCommand({ directory: directory ?? '' }),
            pack.guests.map((guest) => this.getGuestView(guest, currentPack.ingestedSessionIds, Ll)),
            this.getTherapistView(pack, currentPack.isTherapistEnrolled, currentPack.isTherapistEnrolling, Ll),
            currentPack.progress,
            new PackControlView(
                isRunning,
                hasPendingSession ? Ll.scenario.ingestAll() : null,
                this.getPauseActionLabel(phase, Ll),
                this.getNoticeLabel(phase, Ll),
                currentPack.failureMessage === null ? null : Ll.scenario.failure({ message: currentPack.failureMessage }),
                Ll.scenario.reload(),
                Ll.scenario.resetData(),
            ),
        );
    }

    public getProgressView(progress: IngestProgress): ScenarioProgressView {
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

    private static getOrderedSessions(guest: Guest): readonly Session[] {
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

    private getGuestDetail(guest: Guest, Ll: TranslationFunctions): string {
        const sessions = ScenarioPresenter.getOrderedSessions(guest);
        const first = sessions[0] as Session;
        const last = sessions[sessions.length - 1] as Session;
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
        guest: Guest,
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
        pack: Pack,
        isTherapistEnrolled: boolean,
        isTherapistEnrolling: boolean,
        Ll: TranslationFunctions,
    ): ScenarioTherapistView | null {
        if (pack.therapistSample === null) {
            return null;
        }
        if (isTherapistEnrolling) {
            return new ScenarioTherapistView(Ll.scenario.therapistEnrolling(), null);
        }

        return new ScenarioTherapistView(
            isTherapistEnrolled ? Ll.scenario.therapistEnrolled() : Ll.scenario.therapistNotEnrolled(),
            isTherapistEnrolled ? null : Ll.scenario.enrollTherapist(),
        );
    }
}

Container.register(ScenarioPresenter, () => new ScenarioPresenter(Container.get(Localization)));
