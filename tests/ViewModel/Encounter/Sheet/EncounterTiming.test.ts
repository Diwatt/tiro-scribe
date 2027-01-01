import { Speaker } from '@/Entity/Value/Speaker';
import { DecimalLabel } from '@/Localization';
import { PaceKind, PaceNote } from '@/ViewModel/Encounter/Sheet/Value/PaceNote';
import { TranscriptLine } from '@/ViewModel/Encounter/Sheet/Value/TranscriptLine';
import { TranscriptSegment, TranscriptSegmentKind } from '@/ViewModel/Encounter/Sheet/Value/TranscriptSegment';
import { TurnCue, TurnCueKind } from '@/ViewModel/Encounter/Sheet/Value/TurnCue';
import { TurnTiming } from '@/ViewModel/Encounter/Sheet/Value/TurnTiming';

describe('TurnCue', () => {
    it('always shows an overlap as notable', () => {
        expect(new TurnCue(TurnCueKind.Overlap, 300).isNotable()).toBe(true);
    });

    it('marks a gap longer than two seconds as notable', () => {
        expect(new TurnCue(TurnCueKind.ResponseDelay, 2400).isNotable()).toBe(true);
    });

    it('keeps a gap of two seconds or less discreet', () => {
        expect(new TurnCue(TurnCueKind.Silence, 2000).isNotable()).toBe(false);
    });
});

describe('TranscriptSegment', () => {
    it('builds a pause without text', () => {
        const pause = TranscriptSegment.pause(2100);
        expect(pause.kind).toBe(TranscriptSegmentKind.Pause);
        expect(pause.durationMs).toBe(2100);
        expect(pause.isPause()).toBe(true);
    });

    it('builds spoken text without duration', () => {
        const speech = TranscriptSegment.speech('Hello');
        expect(speech.text).toBe('Hello');
        expect(speech.isPause()).toBe(false);
    });
});

describe('TurnTiming', () => {
    it('has no cue, pace or interruption by default', () => {
        const timing = new TurnTiming(null);
        expect(timing.pace).toBeNull();
        expect(timing.isInterrupted).toBe(false);
    });

    it('marks an interrupted turn', () => {
        expect(TurnTiming.createInterrupted().isInterrupted).toBe(true);
    });
});

describe('PaceNote', () => {
    it('keeps direction and words per minute', () => {
        const note = new PaceNote(PaceKind.Slow, 96);
        expect(note.kind).toBe(PaceKind.Slow);
        expect(note.wordsPerMinute).toBe(96);
    });
});

describe('TranscriptLine timing', () => {
    it('wraps plain text in a single speech segment with no timing', () => {
        const line = TranscriptLine.create('line-0', Speaker.Patient, 'Subject', 'Not really.', '03:26');
        expect(line.segments).toHaveLength(1);
        expect(line.mark.timing).toBe(TurnTiming.NONE);
    });

    it('joins spoken segments and skips pauses in its text', () => {
        const line = new TranscriptLine(
            'line-1',
            Speaker.Patient,
            'Subject',
            [TranscriptSegment.speech('Not really.'), TranscriptSegment.pause(3400), TranscriptSegment.speech('It was tense.')],
            '03:26',
        );
        expect(line.text).toBe('Not really. It was tense.');
    });
});

describe('DecimalLabel', () => {
    it('formats with the requested fraction digits', () => {
        expect(DecimalLabel.format(3.94, 'en', 1)).toBe('3.9');
    });

    it('formats without fraction digits by default', () => {
        expect(DecimalLabel.format(186.4, 'en')).toBe('186');
    });

    it('turns milliseconds into seconds with one decimal', () => {
        expect(DecimalLabel.formatSeconds(2400, 'en')).toBe('2.4');
    });
});
