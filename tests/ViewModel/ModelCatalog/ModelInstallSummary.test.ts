import { ModelInstallStatus } from '@/ViewModel/ModelCatalog/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/ModelCatalog/Value/ModelInstallSummary';

describe('ModelInstallSummary.getProgress', () => {
    it('reports a full bar once ready, even without sizes', () => {
        const summary = new ModelInstallSummary(ModelInstallStatus.Ready, 0, 0);

        expect(summary.getProgress()).toBe(1);
    });

    it('reports an empty bar while the total size is unknown', () => {
        const summary = new ModelInstallSummary(ModelInstallStatus.Installing, 500, 0);

        expect(summary.getProgress()).toBe(0);
    });

    it('weights the downloaded bytes against the catalogue total', () => {
        const summary = new ModelInstallSummary(ModelInstallStatus.Installing, 673_000_000, 4_400_000_000);

        expect(summary.getProgress()).toBeCloseTo(673 / 4400);
    });

    it('keeps the ratio within zero and one', () => {
        expect(new ModelInstallSummary(ModelInstallStatus.Installing, -10, 100).getProgress()).toBe(0);
        expect(new ModelInstallSummary(ModelInstallStatus.Installing, 300, 100).getProgress()).toBe(1);
    });
});

describe('ModelInstallSummary.isBlocked', () => {
    it('blocks every state except ready', () => {
        expect(new ModelInstallSummary(ModelInstallStatus.Ready, 1, 1).isBlocked()).toBe(false);
        expect(new ModelInstallSummary(ModelInstallStatus.NotInstalled, 0, 1).isBlocked()).toBe(true);
        expect(new ModelInstallSummary(ModelInstallStatus.Installing, 1, 2).isBlocked()).toBe(true);
        expect(new ModelInstallSummary(ModelInstallStatus.Paused, 1, 2).isBlocked()).toBe(true);
        expect(new ModelInstallSummary(ModelInstallStatus.Failed, 0, 1).isBlocked()).toBe(true);
    });
});
