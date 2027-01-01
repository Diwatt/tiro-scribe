import { Container } from '@/Core/Container';
import { Speaker, SpeechTurn } from '@/Entity';
import { DecimalLabel, Localization } from '@/Localization';
import { TimecodeFormatter } from '../../Wording/TimecodeFormatter';
import { TurnTimingResolver } from './TurnTimingResolver';
import { TranscriptLine } from './Value/TranscriptLine';
import { TranscriptMark } from './Value/TranscriptMark';
import { type TurnCue, TurnCueKind } from './Value/TurnCue';
import { TurnTiming } from './Value/TurnTiming';

/** TranscriptFormatter - the transcript lines, their timing cues and the doubt mark. */
export class TranscriptFormatter {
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
            if (line.mark.startMs <= startMs && line.mark.startMs >= focusLine.mark.startMs) {
                focusLine = line;
            }
        }

        return focusLine.id;
    }

    /** The patient reads by the given name, by the generic label without one. */
    public getLines(speechTurns: readonly SpeechTurn[], patientName?: string): readonly TranscriptLine[] {
        const timings = this.turnTimingResolver.resolve(speechTurns);

        return speechTurns.map((speechTurn) => {
            const speaker = this.toSpeaker(speechTurn.speakerLabel);
            const timing = timings.get(speechTurn.id) ?? TurnTiming.NONE;

            return TranscriptLine.create(
                speechTurn.id,
                speaker,
                this.getSpeakerLabel(speaker, patientName),
                speechTurn.text,
                TimecodeFormatter.getTimecode(speechTurn.startTime),
                new TranscriptMark(
                    timing,
                    this.isUncertain(speechTurn),
                    speechTurn.startTime,
                    this.getCueLabel(timing),
                ),
            );
        });
    }

    /** The legend of the cue kinds the lines actually carry, null without any cue. */
    public getTimingNote(lines: readonly TranscriptLine[]): string | null {
        const screen = this.localization.getLL().encounterScreen;
        const kinds = new Set(lines.map((line) => line.mark.timing.cue?.kind));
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

    private getSpeakerLabel(speaker: Speaker, patientName?: string): string {
        const encounter = this.localization.getLL().encounter;
        if (speaker === Speaker.Therapist) {
            return encounter.you();
        }

        return patientName ?? encounter.patient();
    }

    /** A turn reads doubtful when its speaker is diluted or the ASR words are below threshold. */
    private isUncertain(speechTurn: SpeechTurn): boolean {
        const isSpeakerUncertain =
            speechTurn.speakerConfidence !== null &&
            speechTurn.speakerConfidence < TranscriptFormatter.UNCERTAIN_SPEAKER_BELOW;

        return isSpeakerUncertain || speechTurn.confidence < TranscriptFormatter.UNCERTAIN_TRANSCRIPTION_BELOW;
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
    TranscriptFormatter,
    () => new TranscriptFormatter(Container.get(Localization), Container.get(TurnTimingResolver)),
);
