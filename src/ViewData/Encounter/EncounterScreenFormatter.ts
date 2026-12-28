import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Speaker } from '@/Components/Primitives';
import { Container } from '@/Core/Container';
import type { EncounterSummary } from '@/Entity';
import { RecoveryStatus, SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterPreview } from './EncounterPreview';
import type { EncounterPreviewSource } from './EncounterPreviewSource';
import { EncounterSummaryFormatter } from './EncounterSummaryFormatter';
import { SpeakerTalkTimeline } from './SpeakerTalkTimeline';

import { TranscriptLine } from './TranscriptLine';
import { TurnCueKind } from './TurnCue';
import { TurnTiming } from './TurnTiming';
import { TurnTimingResolver } from './TurnTimingResolver';

dayjs.extend(duration);

/**
 * EncounterScreenFormatter – the fiche's presentation: it translates the
 * domain data of EncounterScreenSnapshot into the screen model (heading
 * title, transcript lines with speaker and mm:ss offsets). The React components stay dumb.
 */
export class EncounterScreenFormatter {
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

    public constructor(
        private readonly localization: Localization,
        private readonly turnTimingResolver: TurnTimingResolver,
    ) {}

    /** The fiche's heading title, in the app's date wording. The stored dayjs
     * reads in UTC (DayjsType), the clock of the reader is the local one. */
    public getTitleOf(createdAt: Dayjs): string {
        return createdAt.local().format(this.translationFunctions().encounterScreen.titleFormat());
    }

    /** The displayed name of the subject: its memorable label when set, the
     * pseudonym at this 1-based creation rank otherwise, or the generic subject
     * label while the fiche carries no attributed patient. */
    public getPatientName(patientRank: number | null = null, memorableLabel: string | null = null): string {
        const translation = this.translationFunctions();
        if (patientRank === null) {
            return translation.encounterScreen.defaultPatientName();
        }
        const label = (memorableLabel ?? '').trim();
        if (label !== '') {
            return label;
        }

        return translation.patientList.pseudonym({ number: patientRank });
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
            size: Math.floor(availableDiskBytes / EncounterScreenFormatter.BYTES_PER_GIGABYTE),
        });
    }

    public getLinesOf(speechTurns: readonly SpeechTurn[]): readonly TranscriptLine[] {
        const timings = this.turnTimingResolver.resolve(speechTurns);

        return speechTurns.map((speechTurn) => {
            const speaker = this.toSpeaker(speechTurn.speakerLabel);

            return TranscriptLine.create(
                speechTurn.id,
                speaker,
                this.getSpeakerLabelOf(speaker),
                speechTurn.text,
                this.formatTurnTime(speechTurn.startTime),
                timings.get(speechTurn.id) ?? TurnTiming.NONE,
                this.isUncertain(speechTurn),
            );
        });
    }

    /** The speaking-time facts of the fiche: runs, per-speaker talk and the
     * patient's share, read from the stored turns. */
    /** The legend of the timing cues the lines actually carry: only the kinds
     * shown, and nothing when the transcript has no cue at all. */
    public getTimingNoteOf(lines: readonly TranscriptLine[]): string | null {
        const screen = this.translationFunctions().encounterScreen;
        const kinds = new Set(lines.map((line) => line.timing.cue?.kind));
        const cues: string[] = [];
        if (kinds.has(TurnCueKind.ResponseDelay)) {
            cues.push(screen.timingCueResponseDelay());
        }
        if (kinds.has(TurnCueKind.Silence)) {
            cues.push(screen.timingCueSilence());
        }
        if (kinds.has(TurnCueKind.Overlap)) {
            cues.push(screen.timingCueOverlap());
        }

        return cues.length === 0 ? null : screen.timingNote({ cues: cues.join(', ') });
    }

    public getSpeakerTimelineOf(speechTurns: readonly SpeechTurn[], totalDurationMs: number): SpeakerTalkTimeline {
        return SpeakerTalkTimeline.of(speechTurns, totalDurationMs);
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
     * block: its paragraphs and the map progress. */
    public getSummaryOf(summary: EncounterSummary | null): EncounterSummaryFormatter | null {
        if (summary === null) {
            return null;
        }
        const paragraphs = summary
            .getText()
            .split(/\n\n+/)
            .map((paragraph) => paragraph.trim())
            .filter((paragraph) => paragraph !== '');

        return new EncounterSummaryFormatter(paragraphs, summary.isComplete, summary.getBlocks().length);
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

    /** The home row date: day and month with the time ('4 Nov · 17:00'), plus the
     * year when the encounter is not from the current year. */
    public getPreviewDateOf(createdAt: Dayjs, now: Dayjs = dayjs()): string {
        const home = this.translationFunctions().homeScreen;
        const local = createdAt.local();
        const format = local.year() === now.local().year() ? home.recentDateFormat() : home.recentDateFormatOtherYear();

        return local.format(format);
    }

    /** One row of the home's recent list: the subject's displayed name (label
     * or pseudonym, generic without a patient), the date and the transcript's
     * opening words as the excerpt. */
    public getPreviewOf(source: EncounterPreviewSource, now: Dayjs = dayjs()): EncounterPreview {
        return new EncounterPreview(
            source.uuid,
            this.getPatientName(source.patientRank, source.memorableLabel),
            this.getPreviewDateOf(source.createdAt, now),
            source.excerpt,
            0,
            source.patientKey ?? '',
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
            speechTurn.speakerConfidence < EncounterScreenFormatter.UNCERTAIN_SPEAKER_BELOW;

        return isSpeakerUncertain || speechTurn.confidence < EncounterScreenFormatter.UNCERTAIN_TRANSCRIPTION_BELOW;
    }
}

Container.register(
    EncounterScreenFormatter,
    () => new EncounterScreenFormatter(Container.get(Localization), Container.get(TurnTimingResolver)),
);
