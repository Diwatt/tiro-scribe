import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { AudioIngestException } from '../Exception/AudioIngestException';
import type { TimeRange } from '../Value/TimeRange';
import { AudioFileReader } from './AudioFileReader';
import { PcmDecoder } from './PcmDecoder';

/** Reads an audio file from disk and decodes it, whole or a time range, to 16 kHz mono float samples. */
export class AudioFileDecoder {
    /** Below this share of the requested range, a truncated range is logged. */
    private static readonly SHORT_RANGE_WARNING_RATIO = 0.5;

    public constructor(
        private readonly logger: AppLogger,
        private readonly fileReader: AudioFileReader,
        private readonly pcmDecoder: PcmDecoder,
    ) {}

    public async decodeFile(audioPath: string): Promise<Float32Array> {
        return this.pcmDecoder.decode(await this.fileReader.readBytes(audioPath), audioPath);
    }

    /**
     * Returns the samples of the range, truncated at the end of the file.
     * @throws {AudioIngestException} When the range starts after the end of the file.
     */
    public async decodeRange(audioPath: string, timeRange: TimeRange): Promise<Float32Array> {
        const samples = await this.decodeFile(audioPath);
        const startSample = Math.floor(AudioFormat.getNbSamplesOf(timeRange.startMs));
        const endSample = Math.floor(AudioFormat.getNbSamplesOf(timeRange.endMs));

        if (samples.length < startSample) {
            throw new AudioIngestException(
                `Range starts at sample ${startSample} but audio only has ${samples.length} samples`,
                'SEGMENT_OUT_OF_BOUNDS',
            );
        }

        const actualEndSample = Math.min(endSample, samples.length);
        const nbRequestedSamples = endSample - startSample;
        const nbActualSamples = actualEndSample - startSample;
        if (nbActualSamples < nbRequestedSamples * AudioFileDecoder.SHORT_RANGE_WARNING_RATIO) {
            this.logger.warn('AudioFileDecoder: range shorter than requested', {
                nbRequestedSamples,
                nbActualSamples,
                nbFileSamples: samples.length,
            });
        }

        return samples.subarray(startSample, actualEndSample);
    }
}

Container.register(
    AudioFileDecoder,
    () => new AudioFileDecoder(Container.get(AppLogger), Container.get(AudioFileReader), Container.get(PcmDecoder)),
);
