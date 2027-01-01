import { AudioFormat } from '@/Core/AudioFormat';
import type { Vad, VadConfig } from '@/InferenceModel/Vad';
import type { PcmSampleConverter } from '@/Math';
import { AudioCutter } from './AudioCutter';
import { VadFramer } from './VadFramer';
import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';
import type { CutPhrase } from './Value/CutPhrase';

/**
 * LiveRecordingCutter - the live capture cutting stack: the production
 * components fed one plaintext lot at a time, sharing the encrypted
 * recording's sample counter. A gap marker advances the counter without
 * touching the VAD, so a missed range never shifts the offline replay bounds.
 */
export class LiveRecordingCutter {
    public static open(
        vad: Vad,
        sampleConverter: PcmSampleConverter,
        cutterPolicy: AudioCutterPolicy,
    ): LiveRecordingCutter {
        vad.reset();
        const config: VadConfig = vad.getConfig();

        return new LiveRecordingCutter(
            vad,
            sampleConverter,
            new VadFramer(config.windowSamples),
            AudioCutter.createForVadConfig(config, cutterPolicy),
        );
    }

    private nbCoveredSamples = 0;

    private constructor(
        private readonly vad: Vad,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly framer: VadFramer,
        private readonly cutter: AudioCutter,
    ) {}

    /** A missed sample range: the counter advances, the VAD state stays as if
     * nothing arrived - the offline replay recomputes the range from the
     * encrypted recording. */
    public coverGap(nbSamples: number): void {
        this.nbCoveredSamples += nbSamples;
    }

    public async cutBytes(data: Uint8Array): Promise<CutPhrase[]> {
        const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(data));
        this.nbCoveredSamples += samples.length;

        const phrases: CutPhrase[] = [];
        for (const vadFrame of this.framer.frame(samples)) {
            const speechProbability = await this.vad.run(vadFrame);
            const phrase = this.cutter.cut(vadFrame, speechProbability);
            if (phrase !== null) {
                phrases.push(phrase);
            }
        }

        return phrases;
    }

    public flushOpenPhrase(): CutPhrase | null {
        return this.cutter.flushOpenPhrase();
    }

    public getCoveredMs(): number {
        return AudioFormat.getDurationMs(this.nbCoveredSamples);
    }
}
