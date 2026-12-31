import { PipelinePhase, PipelineStopwatch } from '../../src/Pipeline/Value/PipelineStopwatch';

describe('PipelineStopwatch', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should return zero timings on a fresh accumulator', () => {
        const timings = new PipelineStopwatch();

        expect(timings.getMs(PipelinePhase.Decrypt)).toBe(0);
        expect(timings.getMs(PipelinePhase.Convert)).toBe(0);
        expect(timings.getMs(PipelinePhase.Vad)).toBe(0);
        expect(timings.getMs(PipelinePhase.Cut)).toBe(0);
        expect(timings.getMs(PipelinePhase.Asr)).toBe(0);
        expect(timings.getTotalMs()).toBe(0);
    });

    it('should accumulate each phase across multiple adds', () => {
        const timings = new PipelineStopwatch();

        timings.add(PipelinePhase.Decrypt, 10);
        timings.add(PipelinePhase.Decrypt, 5);
        timings.add(PipelinePhase.Convert, 3);
        timings.add(PipelinePhase.Vad, 200);
        timings.add(PipelinePhase.Vad, 50);
        timings.add(PipelinePhase.Cut, 1);
        timings.add(PipelinePhase.Asr, 1500);
        timings.add(PipelinePhase.Asr, 700);

        expect(timings.getMs(PipelinePhase.Decrypt)).toBe(15);
        expect(timings.getMs(PipelinePhase.Convert)).toBe(3);
        expect(timings.getMs(PipelinePhase.Vad)).toBe(250);
        expect(timings.getMs(PipelinePhase.Cut)).toBe(1);
        expect(timings.getMs(PipelinePhase.Asr)).toBe(2200);
    });

    it('should exclude decrypt from the measured phases sum', () => {
        const timings = new PipelineStopwatch();

        timings.add(PipelinePhase.Decrypt, 100);
        timings.add(PipelinePhase.Convert, 3);
        timings.add(PipelinePhase.Vad, 250);
        timings.add(PipelinePhase.Cut, 1);
        timings.add(PipelinePhase.Asr, 2200);

        expect(timings.getPhasesMs()).toBe(2454);
    });

    it('should sum every phase in the total', () => {
        const timings = new PipelineStopwatch();

        timings.add(PipelinePhase.Decrypt, 15);
        timings.add(PipelinePhase.Convert, 3);
        timings.add(PipelinePhase.Vad, 250);
        timings.add(PipelinePhase.Cut, 1);
        timings.add(PipelinePhase.Asr, 2200);

        expect(timings.getTotalMs()).toBe(2469);
    });

    it('should attribute the pull wall remainder to decrypt', () => {
        jest.spyOn(Date, 'now').mockReturnValue(1000);
        const timings = new PipelineStopwatch();
        timings.add(PipelinePhase.Convert, 3);

        timings.attributeRemainderToDecrypt(950, 3);

        expect(timings.getMs(PipelinePhase.Decrypt)).toBe(50);
    });

    it('should subtract the phases measured since the pull start from the decrypt remainder', () => {
        jest.spyOn(Date, 'now').mockReturnValue(1000);
        const timings = new PipelineStopwatch();
        const phasesMsAtStart = timings.getPhasesMs();

        timings.add(PipelinePhase.Vad, 20);
        timings.attributeRemainderToDecrypt(950, phasesMsAtStart);

        // the 50 ms wall minus the 20 ms of vad measured after the start
        expect(timings.getMs(PipelinePhase.Decrypt)).toBe(30);
    });
});
