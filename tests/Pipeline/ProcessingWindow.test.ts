import { ProcessingWindow } from '@/Pipeline/ProcessingWindow';
import { BackgroundProcessingSource } from '@/Pipeline/DeviceState/BackgroundProcessingFeed';

describe(ProcessingWindow, () => {
    it('counts the units of every finished pass and carries the source into the report', () => {
        const window = new ProcessingWindow(BackgroundProcessingSource.SessionEnded, 1_000);
        window.addUnits(2);
        window.addUnits(3);

        const report = window.close(9_000);

        expect(report.source).toBe(BackgroundProcessingSource.SessionEnded);
        expect(report.nbUnits).toBe(5);
    });

    it('fixes the duration from the opening to the closing', () => {
        const window = new ProcessingWindow(BackgroundProcessingSource.SessionEnded, 1_000);

        const report = window.close(4_500);

        expect(report.durationMs).toBe(3_500);
    });
});
