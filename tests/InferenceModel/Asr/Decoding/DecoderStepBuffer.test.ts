import { DecoderStepBuffer } from '@/InferenceModel/Asr';

describe(DecoderStepBuffer, () => {
    it('writes the fed token and its position', () => {
        const nextTokenStep = DecoderStepBuffer.create(4, 3);

        nextTokenStep.prepare(50258, 2);

        expect(nextTokenStep.getToken()[0]).toBe(50258n);
        expect(nextTokenStep.getPosition()[0]).toBe(2n);
    });

    it('marks only the current slot for writing', () => {
        const nextTokenStep = DecoderStepBuffer.create(4, 3);

        nextTokenStep.prepare(1, 1);
        nextTokenStep.prepare(1, 2);

        expect(Array.from(nextTokenStep.getWriteMask())).toEqual([0, 0, 1, 0]);
    });

    it('marks every slot up to the position as live', () => {
        const nextTokenStep = DecoderStepBuffer.create(4, 3);

        nextTokenStep.prepare(1, 2);

        expect(Array.from(nextTokenStep.getActiveMask())).toEqual([1, 1, 1, 0]);
    });

    it('drops the previous segment slots when a new segment restarts at position 0', () => {
        const nextTokenStep = DecoderStepBuffer.create(4, 3);
        nextTokenStep.prepare(1, 3);

        nextTokenStep.prepare(1, 0);

        expect(Array.from(nextTokenStep.getActiveMask())).toEqual([1, 0, 0, 0]);
    });

    it('allocates the scores destination at the vocabulary size', () => {
        expect(DecoderStepBuffer.create(4, 3).getScoresDestination()).toHaveLength(3);
    });
});
