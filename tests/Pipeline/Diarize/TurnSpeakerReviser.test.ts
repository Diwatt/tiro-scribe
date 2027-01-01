import type { AppLogger } from '@/Core/AppLogger';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnSpeakerReviser } from '@/Pipeline/Diarize/TurnSpeakerReviser';
import { PhraseVoiceprint } from '@/Pipeline/Diarize/Value/PhraseVoiceprint';
import { VoiceprintVector } from '@/Pipeline/Diarize/Value/VoiceprintVector';

const THERAPIST_VECTOR = [1, 0, 0, 0];
const PATIENT_VECTOR = [0, 1, 0, 0];

const turnOf = (index: number, label: string, durationMs = 2_000, startMs = index * 3_000): SpeechTurn =>
    new SpeechTurn(`t${index}`, startMs, startMs + durationMs, `texte ${index}`, 0.9, new SpeakerAttribution(label, 0.9), new AsrOrigin('fr', 0));

const phraseOf = (turn: SpeechTurn, vector: readonly number[]): PhraseVoiceprint =>
    new PhraseVoiceprint(
        turn.startTime,
        turn.endTime,
        turn.endTime - turn.startTime,
        turn.endTime - turn.startTime,
        VoiceprintVector.fromValues(vector),
    );

/** Five long turns per voice, alternating, each turn carrying its voice's phrase. */
const makeSession = (): SpeechTurn[] =>
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((index) =>
        turnOf(index, index % 2 === 0 ? 'therapist' : 'patient'),
    );

describe(TurnSpeakerReviser, () => {
    const pass = new TurnSpeakerReviser({ debug: () => undefined } as unknown as AppLogger);

    it('revises a long turn the per-turn vote landed on the wrong voice', () => {
        const turns = makeSession();
        turns[2] = turnOf(2, 'patient');
        turns[3] = turnOf(3, 'therapist');
        const phrases = turns.map((turn) =>
            phraseOf(turn, Number(turn.id.slice(1)) % 2 === 0 ? THERAPIST_VECTOR : PATIENT_VECTOR),
        );

        const revised = pass.revise(turns, phrases);

        expect(revised.get(2)).toBe('therapist');
        expect(revised.get(3)).toBe('patient');
    });

    it('leaves a correct long turn untouched', () => {
        const turns = makeSession();
        const phrases = turns.map((turn) =>
            phraseOf(turn, Number(turn.id.slice(1)) % 2 === 0 ? THERAPIST_VECTOR : PATIENT_VECTOR),
        );

        expect(pass.revise(turns, phrases).size).toBe(0);
    });

    it('never touches a turn shorter than the floor', () => {
        const turns = makeSession();
        const shortTurn = turnOf(10, 'therapist', 600, 30_000);
        turns.push(shortTurn);
        const phrases = turns.map((turn) =>
            phraseOf(turn, turn.id === 't10' ? PATIENT_VECTOR : Number(turn.id.slice(1)) % 2 === 0 ? THERAPIST_VECTOR : PATIENT_VECTOR),
        );

        expect(pass.revise(turns, phrases).has(10)).toBe(false);
    });

    it('does nothing on a single-voice session', () => {
        const turns = makeSession();
        const phrases = turns.map((turn) => phraseOf(turn, THERAPIST_VECTOR));

        expect(pass.revise(turns, phrases).size).toBe(0);
    });

    it('does nothing when too few turns are long enough', () => {
        const turns = [turnOf(0, 'therapist'), turnOf(1, 'patient')];
        const phrases = turns.map((turn) => phraseOf(turn, turn.speakerLabel === 'therapist' ? THERAPIST_VECTOR : PATIENT_VECTOR));

        expect(pass.revise(turns, phrases).size).toBe(0);
    });

    it('does nothing without a single therapist turn to anchor the orientation', () => {
        const turns = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((index) => turnOf(index, 'patient'));
        const phrases = turns.map((turn, index) => phraseOf(turn, index % 2 === 0 ? THERAPIST_VECTOR : PATIENT_VECTOR));

        expect(pass.revise(turns, phrases).size).toBe(0);
    });

    it('does nothing without phrases to embed', () => {
        expect(pass.revise(makeSession(), []).size).toBe(0);
    });
});
