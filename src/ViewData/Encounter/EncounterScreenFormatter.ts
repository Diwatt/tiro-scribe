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
import { EncounterSummaryFormatter } from './EncounterSummaryFormatter';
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

    public constructor(
        private readonly localization: Localization,
        private readonly turnTimingResolver: TurnTimingResolver,
    ) {}

    /** The fiche's heading title, in the app's date wording. The stored dayjs
     * reads in UTC (DayjsType), the clock of the reader is the local one. */
    public getTitle(createdAt: Dayjs): string {
        return createdAt.local().format(this.translationFunctions().encounterScreen.titleFormat());
    }

    /** The readable fiche duration ('52 min'). */
    public getDuration(totalDurationMs: number): string {
        return this.translationFunctions().encounterScreen.durationMinutes({
            nb: this.getMinutes(dayjs.duration(totalDurationMs)),
        });
    }

    /** The last line starting at or before the passage time; a NaN time (an
     * absent or unreadable route parameter) has no focus. */
    public getFocusLineId(lines: readonly TranscriptLine[], startMs: number): string | null {
        if (lines.length === 0 || Number.isNaN(startMs)) {
            return null;
        }
        let focusLine = lines[0] as TranscriptLine;
        for (const line of lines) {
            if (line.startMs <= startMs && line.startMs >= focusLine.startMs) {
                focusLine = line;
            }
        }

        return focusLine.id;
    }

    public getLines(speechTurns: readonly SpeechTurn[]): readonly TranscriptLine[] {
        const timings = this.turnTimingResolver.resolve(speechTurns);

        return speechTurns.map((speechTurn) => {
            const speaker = this.toSpeaker(speechTurn.speakerLabel);

            return TranscriptLine.create(
                speechTurn.id,
                speaker,
                this.getSpeakerLabel(speaker),
                speechTurn.text,
                this.formatTurnTime(speechTurn.startTime),
                timings.get(speechTurn.id) ?? TurnTiming.NONE,
                this.isUncertain(speechTurn),
                speechTurn.startTime,
            );
        });
    }

    /** The legend of the timing cues the lines actually carry: only the kinds
     * shown, and nothing when the transcript has no cue at all. */
    public getTimingNote(lines: readonly TranscriptLine[]): string | null {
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

    /** The fiche's rank caption ('3ᵉ séance'), null while no patient is
     * attached so the caption row stays empty. */
    public getRank(rank: number | null): string | null {
        if (rank === null) {
            return null;
        }

        return this.translationFunctions().encounter.nth({ rank });
    }

    /** The clinical summary as the fiche displays it, null before the first
     * block: its paragraphs and the map progress. */
    public getSummary(summary: EncounterSummary | null): EncounterSummaryFormatter | null {
        if (summary === null) {
            return null;
        }

        return EncounterSummaryFormatter.fromSummary(summary);
    }

    /** The neutral interruption notice of the fiche, null when the capture
     * ended clean: the fiche states the fact, it never interprets it. */
    public getRecoveryNotice(recovery: RecoveryStatus | null): string | null {
        if (recovery !== RecoveryStatus.Interrupted) {
            return null;
        }

        return this.translationFunctions().encounterScreen.recoveredRecordingNotice();
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }

    /** The minutes a duration spans: the plugin's format reads modulo (61 min
     * reads 01), so the total comes from asMinutes(). */
    private getMinutes(total: Duration): number {
        return Math.floor(total.asMinutes());
    }

    private formatTurnTime(startTimeMs: number): string {
        const total = dayjs.duration(startTimeMs);
        const minutes = this.getMinutes(total);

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

    private getSpeakerLabel(speaker: Speaker): string {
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
