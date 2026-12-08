import { SimilarityCell } from '@/DevConsole/Value/SimilarityCell';
import { SpeakerLineSimilarity } from '@/DevConsole/Value/SpeakerLineSimilarity';
import { SpeakerCalibrationState } from '@/DevConsole/State/SpeakerCalibrationState';
import { VoiceLabel } from '@/Pipeline/Diarize/Value/VoiceLabel';

const THERAPIST = VoiceLabel.THERAPIST;
const PATIENT = VoiceLabel.PATIENT;

describe('SpeakerCalibrationState.scoreSimilarityMatrix', () => {
    it('groups one cell per actual-voice/profile pair with the similarity distribution', () => {
        const cells = SpeakerCalibrationState.scoreSimilarityMatrix([
            new SpeakerLineSimilarity(THERAPIST, THERAPIST, 0.6),
            new SpeakerLineSimilarity(THERAPIST, THERAPIST, 0.7),
            new SpeakerLineSimilarity(THERAPIST, PATIENT, 0.1),
            new SpeakerLineSimilarity(PATIENT, THERAPIST, 0.2),
            new SpeakerLineSimilarity(PATIENT, PATIENT, 0.5),
        ]);

        expect(cells).toHaveLength(4);
        expect(getCell(cells, THERAPIST, THERAPIST)).toMatchObject({ minSimilarity: 0.6, maxSimilarity: 0.7, nbChunks: 2 });
        expect(getCell(cells, THERAPIST, THERAPIST).getMeanSimilarity()).toBeCloseTo(0.65, 5);
        expect(getCell(cells, THERAPIST, PATIENT)).toMatchObject({ minSimilarity: 0.1, maxSimilarity: 0.1, nbChunks: 1 });
        expect(getCell(cells, PATIENT, THERAPIST)).toMatchObject({ minSimilarity: 0.2, maxSimilarity: 0.2, nbChunks: 1 });
        expect(getCell(cells, PATIENT, PATIENT)).toMatchObject({ minSimilarity: 0.5, maxSimilarity: 0.5, nbChunks: 1 });
    });

    it('keeps an unknown voice as its own cell', () => {
        const cells = SpeakerCalibrationState.scoreSimilarityMatrix([
            new SpeakerLineSimilarity('stranger', THERAPIST, 0.3),
        ]);

        expect(cells).toHaveLength(1);
        expect(cells[0].actualVoice).toBe('stranger');
        expect(cells[0].profile).toBe(THERAPIST);
    });

    it('returns no cell when no similarity was scored', () => {
        expect(SpeakerCalibrationState.scoreSimilarityMatrix([])).toHaveLength(0);
    });
});

describe('SimilarityCell', () => {
    it('averages the scored values', () => {
        expect(SimilarityCell.getMean([0.2, 0.4, 0.6])).toBeCloseTo(0.4, 5);
    });
});

function getCell(cells: readonly SimilarityCell[], actualVoice: string, profile: string): SimilarityCell {
    const cell = cells.find((candidate) => candidate.actualVoice === actualVoice && candidate.profile === profile);
    if (cell == null) {
        throw new Error(`no cell for ${actualVoice}->${profile}`);
    }

    return cell;
}
