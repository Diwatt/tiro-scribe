import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { Pitch, PitchEstimate } from '@/InferenceModel/Pitch';
import { WordBreaker } from '../Collation/WordBreaker';
import { IntensitySummary } from './Value/IntensitySummary';
import { PitchSummary } from './Value/PitchSummary';
import { SpeechRateSummary } from './Value/SpeechRateSummary';
import { TurnProsody } from './Value/TurnProsody';

/**
 * TurnProsodyMeasurer - measures the prosody of one attributed turn on the raw
 * PCM the ASR never normalized: CREPE frames for the melody, frame RMS for the
 * dynamics, the text word count over the turn duration for the rate. A turn
 * shorter than one CREPE frame measures zero frames, never a NaN.
 */
export class TurnProsodyMeasurer {
    public constructor(private readonly wordBreaker: WordBreaker) {}

    public async measure(samples: Float32Array, turn: SpeechTurn, pitch: Pitch): Promise<TurnProsody> {
        const frameSamples = pitch.getConfig().frameSamples;
        const estimates = await this.getFrameEstimatesOf(samples, pitch, frameSamples);

        return new TurnProsody(
            PitchSummary.of(estimates),
            IntensitySummary.of(samples, frameSamples),
            SpeechRateSummary.of(this.wordBreaker.countWords(turn.text), turn.endTime - turn.startTime),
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

Container.register(TurnProsodyMeasurer, () => new TurnProsodyMeasurer(Container.get(WordBreaker)));
