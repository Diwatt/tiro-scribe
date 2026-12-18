import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { Pitch, PitchEstimate } from '@/InferenceModel/Pitch';
import { WordBreaker } from '../../Collation/WordBreaker';
import { AudioFrameGrid } from '../Value/AudioFrameGrid';
import { HighFrequencyEnergyMeasurer } from './HighFrequencyEnergyMeasurer';
import { SignalLevelMeasurer } from './SignalLevelMeasurer';
import { SyllableCounter } from './SyllableCounter';
import { SyllableFrameSequenceBuilder } from './SyllableFrameSequenceBuilder';
import { IntensitySummary } from './Value/IntensitySummary';
import { PitchHistogram } from './Value/PitchHistogram';
import { PitchSummary } from './Value/PitchSummary';
import { SpeechRateSummary } from './Value/SpeechRateSummary';
import { SpeechTurnProsody } from './Value/SpeechTurnProsody';
import { VoicePeriodicityMeasurer } from './VoicePeriodicityMeasurer';

/**
 * SpeechTurnProsodyAnalyzer - measures the prosody of one attributed
 * SpeechTurn on the raw PCM: pitch estimates for melody and histogram, frame
 * RMS for dynamics, syllable frame grid and count, and text word count over
 * duration for rate. A turn shorter than one frame measures zero, never NaN.
 */
export class SpeechTurnProsodyAnalyzer {
    public constructor(
        private readonly wordBreaker: WordBreaker,
        private readonly syllableFrameSequenceBuilder: SyllableFrameSequenceBuilder,
        private readonly syllableCounter: SyllableCounter,
        private readonly signalLevelMeasurer: SignalLevelMeasurer,
        private readonly highFrequencyEnergyMeasurer: HighFrequencyEnergyMeasurer,
        private readonly voicePeriodicityMeasurer: VoicePeriodicityMeasurer,
    ) {}

    public async analyze(samples: Float32Array, turn: SpeechTurn, pitch: Pitch): Promise<SpeechTurnProsody> {
        const frameSamples = pitch.getConfig().frameSamples;
        const frameGrid = new AudioFrameGrid(frameSamples, frameSamples);
        const estimates = await this.runPitchOnFrames(samples, pitch, frameGrid);
        const voicedFrames = estimates.map((estimate) => estimate.hz > 0);
        const syllableFrames = this.syllableFrameSequenceBuilder.build(samples, voicedFrames, frameSamples);

        return new SpeechTurnProsody(
            PitchSummary.of(estimates),
            IntensitySummary.ofLevels(this.signalLevelMeasurer.getLevelsDbfs(samples, frameGrid)),
            SpeechRateSummary.of(this.wordBreaker.countWords(turn.text), turn.endTime - turn.startTime),
            PitchHistogram.ofEstimates(estimates),
            this.syllableCounter.count(syllableFrames.levelsDbfs, syllableFrames.voicedFrames, syllableFrames.hopMs),
            this.highFrequencyEnergyMeasurer.getHighFrequencyEnergyRatioDbOf(samples, syllableFrames.voicedFrames),
            await this.voicePeriodicityMeasurer.getVoicePeriodicityDbOf(samples, syllableFrames.voicedFrames),
        );
    }

    private async runPitchOnFrames(
        samples: Float32Array,
        pitch: Pitch,
        frameGrid: AudioFrameGrid,
    ): Promise<PitchEstimate[]> {
        const estimates: PitchEstimate[] = [];
        for (let frameIndex = 0; frameIndex < frameGrid.getFrameCountIn(samples.length); frameIndex++) {
            const offset = frameGrid.getFrameStartSampleOf(frameIndex);
            estimates.push(await pitch.run(samples.subarray(offset, offset + frameGrid.windowSamples)));
        }

        return estimates;
    }
}

Container.register(
    SpeechTurnProsodyAnalyzer,
    () =>
        new SpeechTurnProsodyAnalyzer(
            Container.get(WordBreaker),
            Container.get(SyllableFrameSequenceBuilder),
            Container.get(SyllableCounter),
            Container.get(SignalLevelMeasurer),
            Container.get(HighFrequencyEnergyMeasurer),
            Container.get(VoicePeriodicityMeasurer),
        ),
);
