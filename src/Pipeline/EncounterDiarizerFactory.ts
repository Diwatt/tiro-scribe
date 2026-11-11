import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Vad } from '@/InferenceModel/Model';
import { Runtime } from '@/InferenceModel/Runtime';
import { BiocodeFactory, SpeakerVectorExtractor } from '@/InferenceModel/Speaker';
import { PcmSampleConverter } from '@/Math';
import { EncounterDiarizer } from './EncounterDiarizer';

/**
 * EncounterDiarizerFactory - loads the vad capability through the Runtime and
 * wires it into an EncounterDiarizer with the speaker vector extractor.
 */
export class EncounterDiarizerFactory {
    public constructor(
        private readonly runtime: Runtime,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly logger: AppLogger,
    ) {}

    public async create(): Promise<EncounterDiarizer> {
        const vad = await this.runtime.getModel<Vad>(Vad.CAPABILITY);

        return new EncounterDiarizer(
            vad,
            Container.get(SpeakerVectorExtractor),
            this.sampleConverter,
            new BiocodeFactory(),
            this.logger,
        );
    }
}

Container.register(
    EncounterDiarizerFactory,
    () =>
        new EncounterDiarizerFactory(
            Container.get(Runtime),
            Container.get(PcmSampleConverter),
            Container.get(AppLogger),
        ),
);
