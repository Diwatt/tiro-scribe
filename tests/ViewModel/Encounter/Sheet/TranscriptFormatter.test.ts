import { Speaker } from '@/Entity';
import { SpeakerAttribution, SpeechTurn } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { DecimalLabel } from '@/Localization';
import { TranscriptFormatter } from '@/ViewModel/Encounter/Sheet/TranscriptFormatter';
import { TurnCueKind } from '@/ViewModel/Encounter/Sheet/Value/TurnCue';
import { TurnTimingResolver } from '@/ViewModel/Encounter/Sheet/TurnTimingResolver';

const localization = new Localization();
const display = new TranscriptFormatter(localization, new TurnTimingResolver());

const makeSpeechTurn = (
    speakerLabel: string,
    startTimeMs: number,
    text: string,
    speakerConfidence: number | null = null,
    confidence = 0.9,
    endTimeMs: number = startTimeMs + 1_500,
): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, endTimeMs, text, confidence, new SpeakerAttribution(speakerLabel, speakerConfidence));

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

describe('TranscriptFormatter', () => {
    it('maps a therapist speech turn to a Speaker.Therapist line with a mm:ss time', () => {
        const lines = display.getLines([makeSpeechTurn('therapist', 134_000, 'How has the week been?')]);

        expect(lines).toHaveLength(1);
        expect(lines[0].speaker).toBe(Speaker.Therapist);
        expect(lines[0].speakerLabel).toBe(localized((translation) => translation.encounter.you()));
        expect(lines[0].text).toBe('How has the week been?');
        expect(lines[0].time).toBe('02:14');
    });

    it('maps patient to Speaker.Patient and unattributed turns to Speaker.Patient', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 10_000, 'Rather better.'),
            makeSpeechTurn('unattributed', 20_000, 'I sleep more.'),
        ]);

        expect(lines).toHaveLength(2);
        expect(lines[0].speaker).toBe(Speaker.Patient);
        expect(lines[0].speakerLabel).toBe(localized((translation) => translation.encounter.patient()));
        expect(lines[1].speaker).toBe(Speaker.Patient);
        expect(lines[1].speakerLabel).toBe(localized((translation) => translation.encounter.patient()));
    });

    it('maps an unknown speaker label to Speaker.Patient', () => {
        const lines = display.getLines([makeSpeechTurn('spk_9d2', 30_000, 'Hello.')]);

        expect(lines[0].speaker).toBe(Speaker.Patient);
    });

    it('attaches the response delay cue to the patient answer', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 10_000, 'How are you?', null, 0.9, 11_000),
            makeSpeechTurn('patient', 12_500, 'Better.', null, 0.9, 13_500),
        ]);

        expect(lines[1].mark.timing.cue?.kind).toBe(TurnCueKind.ResponseDelay);
        expect(lines[1].mark.timing.cue?.durationMs).toBe(1_500);
    });

    it('attaches a long silence cue between turns that are not an answer pair', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 14_000, 'Good.', null, 0.9, 15_000),
        ]);

        expect(lines[1].mark.timing.cue?.kind).toBe(TurnCueKind.Silence);
        expect(lines[1].mark.timing.cue?.durationMs).toBe(3_000);
    });

    it('attaches an overlap cue when the next turn starts before the previous ends', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 10_000, 'And at the weekend, do you', null, 0.9, 12_000),
            makeSpeechTurn('patient', 11_500, 'The weekend is the same.', null, 0.9, 13_000),
        ]);

        expect(lines[1].mark.timing.cue?.kind).toBe(TurnCueKind.Overlap);
        expect(lines[1].mark.timing.cue?.durationMs).toBe(500);
    });

    it('leaves the first turn without a timing cue', () => {
        const lines = display.getLines([makeSpeechTurn('therapist', 10_000, 'Hello.')]);

        expect(lines[0].mark.timing.cue).toBeNull();
    });

    it('pads sub-ten-second times and keeps minutes above 59 readable', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 5_000, 'Early turn.'),
            makeSpeechTurn('patient', 3_661_000, 'Late turn.'),
        ]);

        expect(lines[0].time).toBe('00:05');
        expect(lines[1].time).toBe('61:01');
    });

    it('marks a diluted speaker confidence as uncertain', () => {
        const lines = display.getLines([makeSpeechTurn('therapist', 10_000, 'Doubtful turn.', 0.3)]);

        expect(lines[0].mark.isUncertain).toBe(true);
    });

    it('marks a turn straddling two speakers as uncertain', () => {
        const lines = display.getLines([makeSpeechTurn('patient', 10_000, 'Voices mixed here.', 0.85)]);

        expect(lines[0].mark.isUncertain).toBe(true);
    });

    it('marks a speaker confidence at the display threshold as certain', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 10_000, 'Measured span.', 0.9),
            makeSpeechTurn('therapist', 20_000, 'Fully measured turn.', 0.95),
        ]);

        expect(lines[0].mark.isUncertain).toBe(false);
        expect(lines[1].mark.isUncertain).toBe(false);
    });

    it('marks a low ASR confidence as uncertain', () => {
        const lines = display.getLines([makeSpeechTurn('patient', 10_000, 'Hesitant words.', null, 0.5)]);

        expect(lines[0].mark.isUncertain).toBe(true);
    });

    it('marks a broken-loop confidence as uncertain', () => {
        const lines = display.getLines([makeSpeechTurn('patient', 10_000, 'Stuck decode tail.', null, 0.2)]);

        expect(lines[0].mark.isUncertain).toBe(true);
    });

    it('keeps a confident turn unmarked', () => {
        const lines = display.getLines([makeSpeechTurn('patient', 10_000, 'Confident turn.', 0.9, 0.9)]);

        expect(lines[0].mark.isUncertain).toBe(false);
    });

    it('reads a legacy plain turn without missing-field errors and without a doubt mark', () => {
        const legacyTurn = {
            id: 'legacy-turn',
            startTime: 40_000,
            endTime: 42_000,
            text: 'Stored before the pipeline.',
            speakerLabel: 'unattributed',
            confidence: 0.9,
        } as unknown as SpeechTurn;
        const lines = display.getLines([legacyTurn]);

        expect(lines[0].speaker).toBe(Speaker.Patient);
        expect(lines[0].mark.isUncertain).toBe(false);
    });

    it('hides the timing legend when no line carries a cue', () => {
        const lines = display.getLines([makeSpeechTurn('therapist', 10_000, 'Hello.')]);

        expect(display.getTimingNote(lines)).toBeNull();
    });

    it('names only the silence cue on a transcript with silences alone', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 14_000, 'Good.', null, 0.9, 15_000),
        ]);

        expect(display.getTimingNote(lines)).toBe('Timing cues: silences over 2 s.');
    });

    it('names only the overlap cue on a transcript with overlaps alone', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 10_500, 'Good.', null, 0.9, 12_000),
        ]);

        expect(display.getTimingNote(lines)).toBe('Timing cues: overlaps.');
    });

    it('lists every cue kind present in pipeline order', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 10_000, 'How are you?', null, 0.9, 11_000),
            makeSpeechTurn('patient', 12_500, 'Better.', null, 0.9, 13_500),
            makeSpeechTurn('patient', 20_000, 'And calmer.', null, 0.9, 21_000),
            makeSpeechTurn('therapist', 20_500, 'Good.', null, 0.9, 22_000),
        ]);

        expect(display.getTimingNote(lines)).toBe('Timing cues: response delay, silences over 2 s, overlaps.');
    });

    it('carries the turn start time on every transcript line', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 134_000, 'First turn.'),
            makeSpeechTurn('patient', 161_000, 'Second turn.'),
        ]);

        expect(lines[0].mark.startMs).toBe(134_000);
        expect(lines[1].mark.startMs).toBe(161_000);
    });

    it('focuses the last line starting at or before the passage time', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 134_000, 'First turn.'),
            makeSpeechTurn('patient', 161_000, 'Second turn.'),
            makeSpeechTurn('patient', 190_000, 'Third turn.'),
        ]);

        expect(display.getFocusLineId(lines, 170_000)).toBe('turn-161000');
    });

    it('focuses the first line when the passage time precedes the transcript', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 134_000, 'First turn.'),
            makeSpeechTurn('patient', 161_000, 'Second turn.'),
        ]);

        expect(display.getFocusLineId(lines, 10_000)).toBe('turn-134000');
    });

    it('returns no focus line on an empty transcript', () => {
        expect(display.getFocusLineId([], 10_000)).toBeNull();
    });

    it('returns no focus line when the passage time is not a number', () => {
        const lines = display.getLines([makeSpeechTurn('therapist', 134_000, 'First turn.')]);

        expect(display.getFocusLineId(lines, Number.NaN)).toBeNull();
    });

    it('words the cue label of a response delay in seconds', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 10_000, 'How are you?', null, 0.9, 11_000),
            makeSpeechTurn('patient', 12_500, 'Better.', null, 0.9, 13_500),
        ]);
        const seconds = DecimalLabel.formatSeconds(1_500, localization.getLocale());

        expect(lines[1].mark.cueLabel).toBe(localized((translation) => translation.encounterScreen.responseDelay({ seconds })));
    });

    it('words the cue label of a long silence in seconds', () => {
        const lines = display.getLines([
            makeSpeechTurn('patient', 10_000, 'I slept.', null, 0.9, 11_000),
            makeSpeechTurn('therapist', 14_000, 'Good.', null, 0.9, 15_000),
        ]);
        const seconds = DecimalLabel.formatSeconds(3_000, localization.getLocale());

        expect(lines[1].mark.cueLabel).toBe(localized((translation) => translation.encounterScreen.silence({ seconds })));
    });

    it('words the cue label of an overlap in seconds', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 10_000, 'And at the weekend, do you', null, 0.9, 12_000),
            makeSpeechTurn('patient', 11_500, 'The weekend is the same.', null, 0.9, 13_000),
        ]);
        const seconds = DecimalLabel.formatSeconds(500, localization.getLocale());

        expect(lines[1].mark.cueLabel).toBe(localized((translation) => translation.encounterScreen.overlap({ seconds })));
    });

    it('leaves the cue label empty without a timing cue', () => {
        const lines = display.getLines([makeSpeechTurn('therapist', 10_000, 'Hello.')]);

        expect(lines[0].mark.cueLabel).toBeNull();
    });

    it('carries the speaker initial of the localized label on each line', () => {
        const lines = display.getLines([
            makeSpeechTurn('therapist', 10_000, 'Hello.'),
            makeSpeechTurn('patient', 20_000, 'Hi.'),
        ]);

        expect(lines[0].speakerInitial).toBe(lines[0].speakerLabel.charAt(0).toUpperCase());
        expect(lines[1].speakerInitial).toBe(lines[1].speakerLabel.charAt(0).toUpperCase());
    });
});
