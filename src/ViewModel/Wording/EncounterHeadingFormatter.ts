import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Container } from '@/Core/Container';
import { RecoveryStatus } from '@/Entity';
import { Localization } from '@/Localization';
import type { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';

dayjs.extend(duration);

/** EncounterHeadingFormatter - the encounter sheet heading: title, duration, rank, device tag and recovery notice. */
export class EncounterHeadingFormatter {
    public constructor(private readonly localization: Localization) {}

    public static capitalizeFirst(text: string): string {
        return `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}`;
    }

    /** The tag of the heading: transcribed on device, and the audio destruction once verified. */
    public getDeviceTag(currentAnalysis: CurrentAnalysis): string {
        const screen = this.localization.getLL().encounterScreen;
        if (!currentAnalysis.isAudioDestroyed) {
            return screen.processedOnDevice();
        }

        return `${screen.processedOnDevice()} · ${screen.audioDestroyed()}`;
    }

    /** The readable encounter sheet duration ('52 min'). */
    public getDuration(totalDurationMs: number): string {
        return this.localization.getLL().encounterScreen.durationMinutes({
            nb: this.getMinutes(dayjs.duration(totalDurationMs)),
        });
    }

    /** The encounter sheet's rank caption ('3ᵉ séance'). */
    public getRank(rank: number): string {
        return this.localization.getLL().encounter.nth({ rank });
    }

    /** The neutral interruption notice, null when the capture ended clean. */
    public getRecoveryNotice(recovery: RecoveryStatus | null): string | null {
        if (recovery !== RecoveryStatus.Interrupted) {
            return null;
        }

        return this.localization.getLL().encounterScreen.recoveredRecordingNotice();
    }

    /** The encounter sheet's heading title, in the app's date wording. */
    public getTitle(createdAt: Dayjs): string {
        return EncounterHeadingFormatter.capitalizeFirst(
            createdAt.local().format(this.localization.getLL().encounterScreen.titleFormat()),
        );
    }

    /** A cumulated duration: minutes under one hour, then '10 h 08'. */
    public getTotalDuration(totalDurationMs: number): string {
        const totalMinutes = this.getMinutes(dayjs.duration(totalDurationMs));
        if (totalMinutes < 60) {
            return this.getDuration(totalDurationMs);
        }

        return this.localization.getLL().encounterScreen.durationHours({
            hours: Math.floor(totalMinutes / 60),
            minutes: String(totalMinutes % 60).padStart(2, '0'),
        });
    }

    /** The minutes a duration spans: the plugin's format reads modulo (61 min reads 01). */
    private getMinutes(total: Duration): number {
        return Math.floor(total.asMinutes());
    }
}

Container.register(EncounterHeadingFormatter, () => new EncounterHeadingFormatter(Container.get(Localization)));
