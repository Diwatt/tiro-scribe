import dayjs from 'dayjs';
import type { Duration } from 'dayjs/plugin/duration';
import duration from 'dayjs/plugin/duration';
import { Container } from '@/Core/Container';
import { Speaker, SpeechTurn } from '@/Entity';
import { DecimalLabel, Localization } from '@/Localization';
import { TurnTimingResolver } from './TurnTimingResolver';
import { TranscriptLine } from './Value/TranscriptLine';
import { type TurnCue, TurnCueKind } from './Value/TurnCue';
import { TurnTiming } from './Value/TurnTiming';

dayjs.extend(duration);

/** EncounterTranscriptFormatter - the transcript lines, their timing cues and the doubt mark. */
export class EncounterTranscriptFormatter {
    /** Display thresholds only: a diluted speaker confidence and a low mean token probability
     * show a doubt mark on the turn, the stored values never change. */
    public static readonly UNCERTAIN_SPEAKER_BELOW = 0.9;
    public static readonly UNCERTAIN_TRANSCRIPTION_BELOW = 0.6;

    public constructor(
        private readonly localization: Localization,
        private readonly turnTimingResolver: TurnTimingResolver,
    ) {}

    /** The last line starting at or before the passage time; a NaN time has no focus. */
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
            const timing = timings.get(speechTurn.id) ?? TurnTiming.NONE;

            return TranscriptLine.create(
                speechTurn.id,
                speaker,
                this.getSpeakerLabel(speaker),
                speechTurn.text,
                this.formatTurnTime(speechTurn.startTime),
                timing,
                this.isUncertain(speechTurn),
                speechTurn.startTime,
                this.getCueLabel(timing),
            );
        });
    }

    /** The legend of the cue kinds the lines actually carry, null without any cue. */
    public getTimingNote(lines: readonly TranscriptLine[]): string | null {
        const screen = this.localization.getLL().encounterScreen;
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
        if (cues.length === 0) {
            return null;
        }

        return screen.timingNote({ cues: cues.join(', ') });
    }

    private formatTurnTime(startTimeMs: number): string {
        const total = dayjs.duration(startTimeMs);
        const minutes = this.getMinutes(total);

        return `${String(minutes).padStart(2, '0')}:${total.format('ss')}`;
    }

    private getMinutes(total: Duration): number {
        return Math.floor(total.asMinutes());
    }

    private getCueLabel(timing: TurnTiming): string | null {
        if (timing.cue === null) {
            return null;
        }

        return this.formatCueLabel(timing.cue);
    }

    private formatCueLabel(cue: TurnCue): string {
        const screen = this.localization.getLL().encounterScreen;
        const seconds = DecimalLabel.formatSeconds(cue.durationMs, this.localization.getLocale());
        switch (cue.kind) {
            case TurnCueKind.Overlap:
                return screen.overlap({ seconds });
            case TurnCueKind.Silence:
                return screen.silence({ seconds });
            case TurnCueKind.ResponseDelay:
                return screen.responseDelay({ seconds });
        }
    }

    private getSpeakerLabel(speaker: Speaker): string {
        const encounter = this.localization.getLL().encounter;
        if (speaker === Speaker.Therapist) {
            return encounter.you();
        }

        return encounter.patient();
    }

    /** A turn reads doubtful when its speaker is diluted or the ASR words are below threshold. */
    private isUncertain(speechTurn: SpeechTurn): boolean {
        const isSpeakerUncertain =
            speechTurn.speakerConfidence !== null &&
            speechTurn.speakerConfidence < EncounterTranscriptFormatter.UNCERTAIN_SPEAKER_BELOW;

        return isSpeakerUncertain || speechTurn.confidence < EncounterTranscriptFormatter.UNCERTAIN_TRANSCRIPTION_BELOW;
    }

    private toSpeaker(speakerLabel: string): Speaker {
        // Only the enrolled therapist voice is named; every other voice reads as the patient.
        if (speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL) {
            return Speaker.Therapist;
        }

        return Speaker.Patient;
    }
}

Container.register(
    EncounterTranscriptFormatter,
    () => new EncounterTranscriptFormatter(Container.get(Localization), Container.get(TurnTimingResolver)),
);
