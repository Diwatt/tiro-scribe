import { Transcription } from '@/Entity/Transcription';

describe('Transcription (entity)', () => {
    it('applies defaults on construction', () => {
        const transcription = new Transcription({ encounterId: 'e-1' });
        expect(transcription.getUuid()).toHaveLength(36);
        expect(transcription.getSpeechTurns()).toEqual([]);
        expect(transcription.getModelName()).toBe('');
        expect(transcription.getModelVersion()).toBe('');
    });

    it('stores and returns speechTurns', () => {
        const transcription = new Transcription({ encounterId: 'e-1' });
        const speechTurns = [
            { id: 'u1', startTime: 0, endTime: 1200, text: 'bonjour', speakerLabel: 'P', confidence: 0.97, languageTag: 'fr' },
        ];
        transcription.setSpeechTurns(speechTurns);
        expect(transcription.getSpeechTurns()).toEqual(speechTurns);
    });
});
