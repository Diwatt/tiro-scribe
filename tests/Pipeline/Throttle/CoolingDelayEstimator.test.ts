import { CoolingDelayEstimator } from '@/Pipeline/Throttle/CoolingDelayEstimator';

describe('CoolingDelayEstimator', () => {
    it('starts at the initial delay', () => {
        expect(new CoolingDelayEstimator().getRetryDelayMs()).toBe(CoolingDelayEstimator.INITIAL_DELAY_MS);
    });

    it('grows by the growth factor on each still-strained probe until the cap', () => {
        const estimator = new CoolingDelayEstimator();

        estimator.registerStillStrained();
        expect(estimator.getRetryDelayMs()).toBe(12000);
        estimator.registerStillStrained();
        expect(estimator.getRetryDelayMs()).toBe(18000);
        estimator.registerStillStrained();
        expect(estimator.getRetryDelayMs()).toBe(20000);
        estimator.registerStillStrained();
        expect(estimator.getRetryDelayMs()).toBe(CoolingDelayEstimator.MAX_DELAY_MS);
    });

    it('shrinks by half once cooled, floored at the minimum delay', () => {
        const estimator = new CoolingDelayEstimator();
        estimator.registerStillStrained();
        estimator.registerStillStrained();
        estimator.registerStillStrained();
        expect(estimator.getRetryDelayMs()).toBe(20000);

        estimator.registerCooled();
        expect(estimator.getRetryDelayMs()).toBe(10000);
        estimator.registerCooled();
        expect(estimator.getRetryDelayMs()).toBe(CoolingDelayEstimator.MIN_DELAY_MS);
        estimator.registerCooled();
        expect(estimator.getRetryDelayMs()).toBe(CoolingDelayEstimator.MIN_DELAY_MS);
    });
});
