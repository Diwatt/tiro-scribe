import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { Pitch, PitchEstimate } from '@/InferenceModel/Pitch';
import { WordBreaker } from '../../Collation/WordBreaker';
import { AudioFrameGrid } from '../Value/AudioFrameGrid';
import { HighFrequencyEnergyMeasurer } from './HighFrequencyEnergyMeasurer';
import { SignalLevelMeasurer } from './SignalLevelMeasurer';
import { SpeechTurnProsodyStopwatch } from './SpeechTurnProsodyStopwatch';
import { SyllableCounter } from './SyllableCounter';
import { SyllableFrameSequenceBuilder } from './SyllableFrameSequenceBuilder';
import { IntensitySummary } from './Value/IntensitySummary';
import { SpeechTurnIntensityAnalysis } from './Value/SpeechTurnIntensityAnalysis';
import { SpeechTurnProsody } from './Value/SpeechTurnProsody';
import { SpeechTurnProsodyAnalysis } from './Value/SpeechTurnProsodyAnalysis';
import { SpeechTurnSyllables } from './Value/SpeechTurnSyllables';
import type { SyllableFrameSequence } from './Value/SyllableFrameSequence';
import { VoicePeriodicityMeasurer } from './VoicePeriodicityMeasurer';

/**
 * SpeechTurnProsodyAnalyzer - measures one attributed SpeechTurn on the raw PCM:
 * pitch, RMS dynamics, syllables and rate, either full or intensity-only.
 * A turn shorter than one frame measures zero, never NaN.
 */
export class SpeechTurnProsodyAnalyzer {
    /** Shipped crepe-tiny frame size at 16 kHz: the intensity-only RMS grid matches the full path. */
    public static readonly INTENSITY_FRAME_SAMPLES = 1024;

    public constructor(
        private readonly wordBreaker: WordBreaker,
        private readonly syllableFrameSequenceBuilder: SyllableFrameSequenceBuilder,
        private readonly syllableCounter: SyllableCounter,
        private readonly signalLevelMeasurer: SignalLevelMeasurer,
        private readonly highFrequencyEnergyMeasurer: HighFrequencyEnergyMeasurer,
        private readonly voicePeriodicityMeasurer: VoicePeriodicityMeasurer,
    ) {}

    public async analyze(samples: Float32Array, turn: SpeechTurn, pitch: Pitch): Promise<SpeechTurnProsodyAnalysis> {
        const frameSamples = pitch.getConfig().frameSamples;
        const frameGrid = new AudioFrameGrid(frameSamples, frameSamples);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        const estimates = await stopwatch.timeCrepe(() => this.runPitchOnFrames(samples, pitch, frameGrid));
        const syllables = stopwatch.timeSyllables(() => this.measureSyllables(samples, estimates, frameSamples));
        const highFrequencyEnergyRatioDb = stopwatch.timeHighFrequency(() =>
            this.measureHighFrequency(samples, syllables.frames),
        );
        const voicePeriodicityDb = await stopwatch.timePeriodicity(() =>
            this.measurePeriodicity(samples, syllables.frames),
        );
        const prosody = stopwatch.timeOther(() =>
            SpeechTurnProsody.create(
                estimates,
                this.signalLevelMeasurer.getLevelsDbfs(samples, frameGrid),
                this.wordBreaker.countWords(turn.text),
                turn.endTime - turn.startTime,
                syllables.nbSyllables,
                highFrequencyEnergyRatioDb,
                voicePeriodicityDb,
            ),
        );

        return new SpeechTurnProsodyAnalysis(prosody, stopwatch.buildTiming());
    }

    public measureIntensity(samples: Float32Array): SpeechTurnIntensityAnalysis {
        const frameSamples = SpeechTurnProsodyAnalyzer.INTENSITY_FRAME_SAMPLES;
        const frameGrid = new AudioFrameGrid(frameSamples, frameSamples);
        const stopwatch = new SpeechTurnProsodyStopwatch();
        const intensity = stopwatch.timeOther(() =>
            IntensitySummary.ofLevels(this.signalLevelMeasurer.getLevelsDbfs(samples, frameGrid)),
        );

        return new SpeechTurnIntensityAnalysis(intensity, stopwatch.buildTiming());
    }

    private measureHighFrequency(samples: Float32Array, syllables: SyllableFrameSequence): number | null {
        return this.highFrequencyEnergyMeasurer.getHighFrequencyEnergyRatioDbOf(samples, syllables.voicedFrames);
    }

    private measurePeriodicity(samples: Float32Array, syllables: SyllableFrameSequence): Promise<number | null> {
        return this.voicePeriodicityMeasurer.getVoicePeriodicityDbOf(samples, syllables.voicedFrames);
    }

    private measureSyllables(
        samples: Float32Array,
        estimates: readonly PitchEstimate[],
        frameSamples: number,
    ): SpeechTurnSyllables {
        const voicedFrames = estimates.map((estimate) => estimate.hz > 0);
        const frames = this.syllableFrameSequenceBuilder.build(samples, voicedFrames, frameSamples);
        const nbSyllables = this.syllableCounter.count(frames.levelsDbfs, frames.voicedFrames, frames.hopMs);

        return new SpeechTurnSyllables(frames, nbSyllables);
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
