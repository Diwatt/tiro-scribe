import { AsrException } from '@/Exception';
import { BestTextToken, BestTimestampToken, ChosenToken, DecodeStepReading, TokenScoreShortlist } from '@/InferenceModel/Asr';

const makeShortlist = (...scores: readonly number[]): TokenScoreShortlist => {
    const shortlist = new TokenScoreShortlist();
    scores.forEach((score, index) => {
        shortlist.addToken(index, score, score);
    });

    return shortlist;
};

describe(DecodeStepReading, () => {
    it('picks the best text token when text wins', () => {
        const reading = new DecodeStepReading(
            new BestTextToken(4.0, 400, 3.5),
            new BestTimestampToken(-1, -Infinity, -Infinity),
            makeShortlist(3.5, 3.5),
        );
        const decision = new ChosenToken();

        const chosen = reading.pickChosenToken(decision);

        expect(chosen).toBe(decision);
        expect(chosen.token).toBe(400);
        expect(Math.abs(chosen.logProbability + Math.log(2))).toBeLessThan(1e-12);
    });

    it('picks a timestamp when the timestamp mass dominates', () => {
        const reading = new DecodeStepReading(
            new BestTextToken(4.0, 400, 3.5),
            new BestTimestampToken(50_390, 3.0, 4.5),
            makeShortlist(3.5),
        );

        const chosen = reading.pickChosenToken(new ChosenToken());

        expect(chosen.token).toBe(50_390);
        expect(chosen.logProbability).toBeCloseTo(-1.5, 12);
    });

    it('picks a timestamp whose best score beats the text best', () => {
        const reading = new DecodeStepReading(
            new BestTextToken(3.0, 400, 1.0),
            new BestTimestampToken(50_390, 2.0, 2.5),
            makeShortlist(1.0),
        );

        const chosen = reading.pickChosenToken(new ChosenToken());

        expect(chosen.token).toBe(50_390);
        const expectedShare = Math.exp(-1) + Math.exp(0.5);
        expect(Math.abs(chosen.logProbability + Math.log(expectedShare))).toBeLessThan(1e-12);
    });

    it('rejects a step where no token is allowed', () => {
        const reading = new DecodeStepReading(
            new BestTextToken(-Infinity, -1, -Infinity),
            new BestTimestampToken(-1, -Infinity, -Infinity),
            makeShortlist(),
        );

        expect(() => reading.pickChosenToken(new ChosenToken())).toThrow(AsrException);
    });
});
