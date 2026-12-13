import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity';
import {
    CollationRequest,
    Track,
    TranscriptCollator,
    TranscriptWitness,
    TrackMode,
    WitnessSignalKind,
} from '@/Pipeline';
import type { CollatedTranscript } from '@/Pipeline';

const REFERENCE = 'asr-whisper-large-v3-turbo-int8';

const whisperTurnOf = (text: string, startMs = 0, endMs = 2_000): SpeechTurn =>
    new SpeechTurn('t1', startMs, endMs, text, SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);

const wordsOf = (texts: readonly string[], startMs = 0, confidence = 0.95): SpeechWord[] =>
    texts.map((text, index) => new SpeechWord(text, startMs + index * 300, startMs + index * 300 + 300, confidence));

const statementOf = (text: string, startMs: number, endMs: number, confidence = 0.95): SpeechStatement =>
    new SpeechStatement(text, startMs, endMs, wordsOf(text.split(' '), startMs, confidence));

const collateOf = (turns: readonly SpeechTurn[], tracks: readonly Track[]): CollatedTranscript =>
    Container.get(TranscriptCollator).collate(new CollationRequest(turns, REFERENCE, tracks, 'fr'));

describe(TranscriptWitness, () => {
    const witness = new TranscriptWitness();
    const REFERENCE_TEXT = 'je dors tres mal la nuit';

    it('raises no signal when the native engine agrees word for word', () => {
        const statement = statementOf(REFERENCE_TEXT, 0, 2_000);
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], [new Track('speech', TrackMode.Complete, [statement])]));

        expect(report.hasSignals()).toBe(false);
    });

    it('reports a hole when the native engine heard a statement the reference never carried', () => {
        const statement = statementOf('il parle de son travail', 5_000, 6_600);
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], [new Track('speech', TrackMode.Complete, [statement])]));

        const missed = report.getMissedSpeech();
        expect(missed).toHaveLength(1);
        expect(missed[0]?.kind).toBe(WitnessSignalKind.MissedSpeech);
        expect(missed[0]?.turnId).toBeNull();
        expect(missed[0]?.startMs).toBe(5_000);
        expect(missed[0]?.endMs).toBe(6_600);
    });

    it('flags the turn when a confident engine reads most of it differently', () => {
        const statement = statementOf('le chat mange tout le jour', 0, 2_000);
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], [new Track('speech', TrackMode.Complete, [statement])]));

        expect(report.getUncertainTurnIds()).toEqual(['t1']);
        expect(report.getMissedSpeech()).toHaveLength(0);
        expect(report.signals[0]?.divergence).toBe(1);
    });

    it('never flags a turn on an engine that publishes no confidence (SODA)', () => {
        const statement = statementOf('le chat mange tout le jour', 0, 2_000);
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], [new Track('speech', TrackMode.Partial, [statement])]));

        expect(report.hasSignals()).toBe(false);
    });

    it('keeps a moderate divergence below the strong threshold quiet', () => {
        const reference = whisperTurnOf('je dors tres mal la nuit depuis longtemps');
        const statement = statementOf('je dors tres mal le jour depuis longtemps', 0, 2_000);
        const report = witness.getWitnessOf(collateOf([reference], [new Track('speech', TrackMode.Complete, [statement])]));

        expect(report.hasSignals()).toBe(false);
    });

    it('ignores a native statement too short to be a hole', () => {
        const statement = statementOf('oui bon', 5_000, 5_600);
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], [new Track('speech', TrackMode.Complete, [statement])]));

        expect(report.hasSignals()).toBe(false);
    });

    it('returns an empty report when the encounter carries no native track', () => {
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], []));

        expect(report.hasSignals()).toBe(false);
        expect(report.getMissedSpeech()).toEqual([]);
        expect(report.getUncertainTurnIds()).toEqual([]);
    });

    it('ignores an absent track: the device published no native speech at all', () => {
        const statement = statementOf('il parle de son travail', 5_000, 6_600);
        const report = witness.getWitnessOf(collateOf([whisperTurnOf(REFERENCE_TEXT)], [new Track('speech', TrackMode.Absent, [statement])]));

        expect(report.hasSignals()).toBe(false);
    });
});
