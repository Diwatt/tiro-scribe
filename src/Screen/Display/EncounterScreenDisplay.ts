import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Speaker } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import type { EncounterSummary } from '@/Entity';
import { RecoveryStatus, SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterPreview } from './EncounterPreview';
import { EncounterSummaryDisplay } from './EncounterSummaryDisplay';
import { EncounterVoice } from './EncounterVoice';
import { HabitStatus } from './HabitStatus';
import { SpeakerTalkTimeline } from './SpeakerTalkTimeline';
import { SummaryFactLine } from './SummaryFactLine';
import { TranscriptLine } from './TranscriptLine';
import { TurnTiming } from './TurnTiming';
import { VoiceTrack } from './VoiceTrack';

dayjs.extend(duration);

/**
 * EncounterScreenDisplay – the fiche's presentation: it translates the
 * domain data of EncounterScreenSnapshot into the screen model (heading
 * title, transcript lines with speaker and mm:ss offsets, neutral voice tab
 * until prosody lands). The React components stay dumb.
 */
export class EncounterScreenDisplay {
    /** Display thresholds only: a diluted speaker confidence (a turn straddling
     * two speakers, or carrying a deduced label) and a mean token probability
     * below the transcription threshold show a doubt mark on the turn, the
     * stored values never change. The speaker confidence is the in-session
     * voice split's margin signal (VoiceSplit): 0.9 is the boundary
     * between a toss-up and a clear win, exactly the gray band. */
    public static readonly UNCERTAIN_SPEAKER_BELOW = 0.9;
    /** [TO BE CALIBRATED ON DEVICE] the mean token probability the decoder
     * measured: a broken loop already forces 0.2 at the source. */
    public static readonly UNCERTAIN_TRANSCRIPTION_BELOW = 0.6;
    public static readonly BYTES_PER_GIGABYTE = 1024 ** 3;

    public constructor(private readonly localization: Localization) {}

    /** The fiche's heading title, in the app's date wording. The stored dayjs
     * reads in UTC (DayjsType), the clock of the reader is the local one. */
    public getTitleOf(createdAt: Dayjs): string {
        return createdAt.local().format(this.translationFunctions().encounterScreen.titleFormat());
    }

    /** The patient label shown while the fiche carries no real patient name. */
    public getPatientName(): string {
        return this.translationFunctions().encounterScreen.defaultPatientName();
    }

    /** The readable fiche duration ('52 min'). */
    public getDurationOf(totalDurationMs: number): string {
        return this.translationFunctions().encounterScreen.durationMinutes({
            nb: this.getMinutesOf(dayjs.duration(totalDurationMs)),
        });
    }

    /** The home's free-storage line, floored to whole gigabytes: the display
     * never promises more room than the device holds. */
    public getFreeSpaceOf(availableDiskBytes: number): string {
        return this.translationFunctions().homeScreen.freeSpace({
            size: Math.floor(availableDiskBytes / EncounterScreenDisplay.BYTES_PER_GIGABYTE),
        });
    }

    public getLinesOf(speechTurns: readonly SpeechTurn[]): readonly TranscriptLine[] {
        return speechTurns.map((speechTurn) => {
            const speaker = this.toSpeaker(speechTurn.speakerLabel);

            return TranscriptLine.create(
                speechTurn.id,
                speaker,
                this.getSpeakerLabelOf(speaker),
                speechTurn.text,
                this.formatTurnTime(speechTurn.startTime),
                TurnTiming.NONE,
                this.isUncertain(speechTurn),
            );
        });
    }

    /** The speaking-time facts of the fiche: runs, per-speaker talk and the
     * patient's share, read from the stored turns. */
    public getSpeakerTimelineOf(speechTurns: readonly SpeechTurn[], totalDurationMs: number): SpeakerTalkTimeline {
        return SpeakerTalkTimeline.of(speechTurns, totalDurationMs);
    }

    /** The voice tab stays neutral until prosody lands: no measure, no
     * shift, no habit. */
    public getNeutralVoiceOf(totalDurationMs: number): EncounterVoice {
        const durationMinutes = this.getMinutesOf(dayjs.duration(totalDurationMs));

        return new EncounterVoice(
            new HabitStatus(0, 0, false),
            [],
            null,
            [],
            new VoiceTrack([], 0, 0),
            new VoiceTrack([], 0, 0),
            new VoiceTrack([], 0, 0),
            durationMinutes,
        );
    }

    /** The fiche's rank caption ('3ᵉ séance'), null while no patient is
     * attached so the caption row stays empty. */
    public getRankOf(rank: number | null): string | null {
        if (rank === null) {
            return null;
        }

        return this.translationFunctions().encounter.nth({ rank });
    }

    /** The clinical summary as the fiche displays it, null before the first
     * block: the themes, the facts with their turn cue, and the map progress. */
    public getSummaryOf(summary: EncounterSummary | null): EncounterSummaryDisplay | null {
        if (summary === null) {
            return null;
        }
        const facts = summary.getFacts().map(
            (fact) =>
                new SummaryFactLine(
                    fact.turnId,
                    fact.text,
                    this.formatTurnTime(fact.startTime),
                    this.getSpeakerLabelOf(this.toSpeaker(fact.speakerLabel)),
                ),
        );

        return new EncounterSummaryDisplay(summary.getThemes(), facts, summary.isComplete, summary.getBlocks().length);
    }

    /** The neutral interruption notice of the fiche, null when the capture
     * ended clean: the fiche states the fact, it never interprets it. */
    public getRecoveryNoticeOf(recovery: RecoveryStatus | null): string | null {
        if (recovery !== RecoveryStatus.Interrupted) {
            return null;
        }

        return this.translationFunctions().encounterScreen.recoveredRecordingNotice();
    }

    /** The transcript's empty-state wording: a finished session that carried
     * no speech says so instead of showing a blank transcript. */
    public getNoSpeechNotice(): string {
        return this.translationFunctions().encounterScreen.noSpeechDetected();
    }

    /** One row of the home's recent list: the generic subject label (no names
     * exist on the device), the locale weekday and the transcript's opening
     * words as the excerpt. */
    public getPreviewOf(uuid: string, createdAt: Dayjs, excerpt: string): EncounterPreview {
        return new EncounterPreview(
            uuid,
            this.getPatientName(),
            createdAt.local().format(this.translationFunctions().homeScreen.recentDateFormat()),
            excerpt,
        );
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }

    /** The minutes a duration spans: the plugin's format reads modulo (61 min
     * reads 01), so the total comes from asMinutes(). */
    private getMinutesOf(total: Duration): number {
        return Math.floor(total.asMinutes());
    }

    private formatTurnTime(startTimeMs: number): string {
        const total = dayjs.duration(startTimeMs);
        const minutes = this.getMinutesOf(total);

        return `${String(minutes).padStart(2, '0')}:${total.format('ss')}`;
    }

    private toSpeaker(speakerLabel: string): Speaker {
        // The diarizer's own assumption holds for the display: only the enrolled
        // therapist voice is named, every other voice reads as the patient.
        if (speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL) {
            return Speaker.Therapist;
        }

        return Speaker.Patient;
    }

    private getSpeakerLabelOf(speaker: Speaker): string {
        const encounter = this.translationFunctions().encounter;
        if (speaker === Speaker.Therapist) {
            return encounter.you();
        }

        return encounter.patient();
    }

    /** A turn reads doubtful when its speaker is diluted below the speaker
     * threshold or when the ASR measured the words themselves below the
     * transcription threshold: the same doubt mark carries both ([mot ?]). */
    private isUncertain(speechTurn: SpeechTurn): boolean {
        const isSpeakerUncertain =
            speechTurn.speakerConfidence !== null &&
            speechTurn.speakerConfidence < EncounterScreenDisplay.UNCERTAIN_SPEAKER_BELOW;

        return isSpeakerUncertain || speechTurn.confidence < EncounterScreenDisplay.UNCERTAIN_TRANSCRIPTION_BELOW;
    }
}

Container.register(EncounterScreenDisplay, () => new EncounterScreenDisplay(Container.get(Localization)));
