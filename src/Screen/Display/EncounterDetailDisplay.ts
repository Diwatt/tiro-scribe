import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Speaker } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import type { Encounter, SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterVoice } from './EncounterVoice';
import { HabitStatus } from './HabitStatus';
import { TranscriptLine } from './TranscriptLine';
import { VoiceTrack } from './VoiceTrack';

dayjs.extend(duration);

/**
 * EncounterDetailDisplay – the fiche's presentation: it translates the
 * domain data of EncounterDetailSnapshot into the screen model (heading
 * title, transcript lines with speaker and mm:ss offsets, neutral voice tab
 * until prosody lands). The React components stay dumb.
 */
export class EncounterDetailDisplay {
    private static readonly THERAPIST_LABEL = 'therapist';

    public constructor(private readonly localization: Localization) {}

    /** The fiche's heading title, in the app's date wording. */
    public titleOf(createdAt: Dayjs): string {
        return createdAt.format(this.translationFunctions().encounterDetail.titleFormat());
    }

    /** The patient label shown while the fiche carries no real patient name. */
    public patientName(): string {
        return this.translationFunctions().encounterDetail.defaultPatientName();
    }

    /** The readable fiche duration ('52 min'). */
    public durationOf(totalDurationMs: number): string {
        return this.translationFunctions().encounterDetail.durationMinutes({
            nb: this.minutesOf(dayjs.duration(totalDurationMs)),
        });
    }

    public linesOf(speechTurns: ReadonlyArray<SpeechTurn>): ReadonlyArray<TranscriptLine> {
        return speechTurns.map((speechTurn) =>
            TranscriptLine.create(
                this.toSpeaker(speechTurn.speakerLabel),
                speechTurn.text,
                this.formatTurnTime(speechTurn.startTime),
            ),
        );
    }

    /** The voice tab stays neutral until prosody lands: no measure, no
     * shift, no habit. */
    public neutralVoiceOf(totalDurationMs: number): EncounterVoice {
        const durationMinutes = this.minutesOf(dayjs.duration(totalDurationMs));

        return EncounterVoice.create(
            HabitStatus.create(0, 0, false),
            [],
            null,
            [],
            VoiceTrack.create([], 0, 0),
            VoiceTrack.create([], 0, 0),
            VoiceTrack.create([], 0, 0),
            durationMinutes,
        );
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }

    /** The minutes a duration spans: the plugin's format reads modulo (61 min
     * reads 01), so the total comes from the hours. */
    private minutesOf(total: Duration): number {
        return total.hours() * 60 + total.minutes();
    }

    private formatTurnTime(startTimeMs: number): string {
        const total = dayjs.duration(startTimeMs);
        const minutes = this.minutesOf(total);

        return `${String(minutes).padStart(2, '0')}:${total.format('ss')}`;
    }

    private toSpeaker(speakerLabel: string): Speaker {
        return speakerLabel === EncounterDetailDisplay.THERAPIST_LABEL ? Speaker.Therapist : Speaker.Patient;
    }
}

Container.register(EncounterDetailDisplay, () => new EncounterDetailDisplay(Container.get(Localization)));
