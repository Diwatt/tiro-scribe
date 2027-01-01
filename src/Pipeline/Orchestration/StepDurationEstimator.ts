import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity/Value/StepKey';
import { EmbeddingModel, LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import type { EncounterDurationBasis } from './Value/EncounterDurationBasis';
import { EncounterDurationEstimate } from './Value/EncounterDurationEstimate';
import { EncounterDurationForecast } from './Value/EncounterDurationForecast';

/**
 * StepDurationEstimator - forecasts every step's duration: built-in rates from the
 * Pixel 10a run, or the device's measured job median; an uninstalled model weighs 0.
 */
export class StepDurationEstimator {
    public constructor(
        private readonly calibrationRepository: StepDurationCalibrationRepository,
        private readonly modelConfigResolver: ModelConfigResolver,
    ) {}

    public async estimate(facts: EncounterDurationBasis): Promise<EncounterDurationEstimate> {
        const medians = await this.calibrationRepository.getMedians();
        const hasSummaryModel = (await this.modelConfigResolver.findInstalled(LlmRunner.CAPABILITY)) !== null;
        const hasEmbeddingModel = (await this.modelConfigResolver.findInstalled(EmbeddingModel.CAPABILITY)) !== null;
        const forecast = EncounterDurationForecast.fromBasis(facts, medians, hasSummaryModel, hasEmbeddingModel);
        const expectedMsByStep = new Map<StepKey, number>();
        for (const step of Object.values(StepKey)) {
            expectedMsByStep.set(step, forecast.getExpectedMs(step));
        }

        return new EncounterDurationEstimate(expectedMsByStep);
    }
}

Container.register(
    StepDurationEstimator,
    () =>
        new StepDurationEstimator(Container.get(StepDurationCalibrationRepository), Container.get(ModelConfigResolver)),
);
