import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { Pitch, PitchEstimate } from '@/InferenceModel/Pitch';
import { WordBreaker } from '../../Collation/WordBreaker';
import { SyllableNucleiDetector } from './SyllableNucleiDetector';
import { IntensitySummary } from './Value/IntensitySummary';
import { PitchHistogram } from './Value/PitchHistogram';
import { PitchSummary } from './Value/PitchSummary';
import { SpeechRateSummary } from './Value/SpeechRateSummary';
import { TurnProsody } from './Value/TurnProsody';

/**
 * TurnProsodyAnalyzer - measures one attributed turn on the raw PCM: CREPE
 * frames for melody and histogram, frame RMS for dynamics and syllable nuclei,
 * text word count over duration for rate. A turn shorter than one frame
 * measures zero, never NaN.
 */
export class TurnProsodyAnalyzer {
    public constructor(
        private readonly wordBreaker: WordBreaker,
        private readonly syllableNucleiDetector: SyllableNucleiDetector,
    ) {}

    public async analyze(samples: Float32Array, turn: SpeechTurn, pitch: Pitch): Promise<TurnProsody> {
        const frameSamples = pitch.getConfig().frameSamples;
        const estimates = await this.getFrameEstimatesOf(samples, pitch, frameSamples);
        const levelsDbfs = IntensitySummary.getLevelsDbfsOf(samples, frameSamples);
        const voicedFrames = estimates.map((estimate) => estimate.hz > 0);

        return new TurnProsody(
            PitchSummary.of(estimates),
            IntensitySummary.ofLevels(levelsDbfs),
            SpeechRateSummary.of(this.wordBreaker.countWords(turn.text), turn.endTime - turn.startTime),
            PitchHistogram.ofEstimates(estimates),
            this.syllableNucleiDetector.countNuclei(
                levelsDbfs,
                voicedFrames,
                AudioFormat.getDurationMsOf(frameSamples),
            ),
        );
    }

    private async getFrameEstimatesOf(
        samples: Float32Array,
        pitch: Pitch,
        frameSamples: number,
    ): Promise<PitchEstimate[]> {
        const estimates: PitchEstimate[] = [];
        if (frameSamples <= 0) {
            return estimates;
        }
        const nbFrames = Math.floor(samples.length / frameSamples);
        for (let frameIndex = 0; frameIndex < nbFrames; frameIndex++) {
            const offset = frameIndex * frameSamples;
            estimates.push(await pitch.run(samples.subarray(offset, offset + frameSamples)));
        }

        return estimates;
    }
}

Container.register(
    TurnProsodyAnalyzer,
    () => new TurnProsodyAnalyzer(Container.get(WordBreaker), Container.get(SyllableNucleiDetector)),
);
