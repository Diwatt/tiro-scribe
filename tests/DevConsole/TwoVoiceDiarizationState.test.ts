import { TwoVoiceDiarizationState, TwoVoiceAttributionSummary } from '@/DevConsole/State/TwoVoiceDiarizationState';
import { EncounterDiarizer } from '@/Pipeline/Diarize/EncounterDiarizer';
import { SpeechTurn } from '@/Entity/SpeechTurn';

const UNCERTAIN_CONFIDENCE = 0.5;

const makeTurn = (speakerLabel: string, speakerConfidence: number | null): SpeechTurn =>
    new SpeechTurn('turn-1', 0, 1000, 'hello', speakerLabel, 0.9, null, speakerConfidence, 0);

describe('TwoVoiceDiarizationState.summarizeTurns', () => {
    it('splits the turns across the two speakers', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([
            makeTurn(SpeechTurn.THERAPIST_SPEAKER_LABEL, 1),
            makeTurn(EncounterDiarizer.PATIENT, 1),
            makeTurn(EncounterDiarizer.PATIENT, 1),
        ]);

        expect(summary.nbTurns).toBe(3);
        expect(summary.nbTherapistTurns).toBe(1);
        expect(summary.nbPatientTurns).toBe(2);
        expect(summary.nbUnattributedTurns).toBe(0);
        expect(summary.nbUncertainTurns).toBe(0);
    });

    it('counts a turn below the display threshold as uncertain', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([
            makeTurn(SpeechTurn.THERAPIST_SPEAKER_LABEL, UNCERTAIN_CONFIDENCE),
        ]);

        expect(summary.nbUncertainTurns).toBe(1);
    });

    it('never counts a null confidence as uncertain', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([makeTurn(SpeechTurn.THERAPIST_SPEAKER_LABEL, null)]);

        expect(summary.nbUncertainTurns).toBe(0);
    });

    it('counts an unknown label as unattributed', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([makeTurn('something-else', 1)]);

        expect(summary.nbUnattributedTurns).toBe(1);
        expect(summary.nbTherapistTurns).toBe(0);
        expect(summary.nbPatientTurns).toBe(0);
    });
});

describe('TwoVoiceAttributionSummary', () => {
    it('carries the counts it was built with', () => {
        const summary = new TwoVoiceAttributionSummary(4, 3, 1, 0, 2);

        expect(summary.nbTurns).toBe(4);
        expect(summary.nbTherapistTurns).toBe(3);
        expect(summary.nbPatientTurns).toBe(1);
        expect(summary.nbUnattributedTurns).toBe(0);
        expect(summary.nbUncertainTurns).toBe(2);
    });
});
