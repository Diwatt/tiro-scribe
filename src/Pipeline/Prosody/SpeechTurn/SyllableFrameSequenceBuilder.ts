import { Container } from '@/Core/Container';
import { AudioFrameGrid } from '../Value/AudioFrameGrid';
import { SignalLevelMeasurer } from './SignalLevelMeasurer';
import { SyllableFrameSequence } from './Value/SyllableFrameSequence';

/**
 * SyllableFrameSequenceBuilder - builds the fine 25 ms / 10 ms level envelope for
 * syllable counting and copies each CREPE voiced flag onto the envelope frame
 * whose centre falls in that CREPE frame.
 */
export class SyllableFrameSequenceBuilder {
    public static readonly WINDOW_MS = 25;
    public static readonly HOP_MS = 10;

    public constructor(private readonly signalLevelMeasurer: SignalLevelMeasurer) {}

    public build(samples: Float32Array, crepeVoicedFrames: readonly boolean[], crepeFrameSamples: number): SyllableFrameSequence {
        const frameGrid = AudioFrameGrid.fromDurations(
            SyllableFrameSequenceBuilder.WINDOW_MS,
            SyllableFrameSequenceBuilder.HOP_MS,
        );
        const levelsDbfs = this.signalLevelMeasurer.getLevelsDbfs(samples, frameGrid);
        const syllableFrameVoicing = this.getSyllableFrameVoicing(
            levelsDbfs.length,
            crepeVoicedFrames,
            crepeFrameSamples,
            frameGrid,
        );

        return new SyllableFrameSequence(levelsDbfs, syllableFrameVoicing, frameGrid.getHopMs());
    }

    /** Each syllable frame takes the voiced flag of the CREPE frame covering its window centre. */
    private getSyllableFrameVoicing(
        nbSyllableFrames: number,
        crepeVoicedFrames: readonly boolean[],
        crepeFrameSamples: number,
        frameGrid: AudioFrameGrid,
    ): boolean[] {
        const syllableFrameVoicing = new Array<boolean>(nbSyllableFrames).fill(false);
        if (crepeFrameSamples <= 0) {
            return syllableFrameVoicing;
        }
        for (let syllableFrameIndex = 0; syllableFrameIndex < nbSyllableFrames; syllableFrameIndex++) {
            const windowCenterSample = frameGrid.getFrameCenterSampleOf(syllableFrameIndex);
            const crepeFrameIndex = Math.floor(windowCenterSample / crepeFrameSamples);
            syllableFrameVoicing[syllableFrameIndex] = crepeVoicedFrames[crepeFrameIndex] === true;
        }

        return syllableFrameVoicing;
    }
}

Container.register(
    SyllableFrameSequenceBuilder,
    () => new SyllableFrameSequenceBuilder(Container.get(SignalLevelMeasurer)),
);
