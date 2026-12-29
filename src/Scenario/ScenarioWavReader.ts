import { File, FileMode } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { ScenarioException } from './Exception/ScenarioException';
import { ScenarioWavHeader } from './Value/ScenarioWavHeader';

/**
 * ScenarioWavReader - reads the pack WAV files: the RIFF header that locates
 * the PCM samples (the encryptor seals from that offset), and the decoded
 * float samples of the short practitioner enrollment clip.
 */
export class ScenarioWavReader {
    public static readonly HEADER_MAX_BYTES = 1024;
    private static readonly FILE_SCHEME = 'file://';
    private static readonly MAX_INT16 = 32768;

    /** expo-file-system takes file:// URIs, the pack paths are bare POSIX paths. */
    public static toFileUri(path: string): string {
        return path.startsWith(ScenarioWavReader.FILE_SCHEME) ? path : `${ScenarioWavReader.FILE_SCHEME}${path}`;
    }

    /** @throws {ScenarioException} When the file is missing or not 16 kHz mono 16-bit PCM. */
    public async readHeader(sourcePath: string): Promise<ScenarioWavHeader> {
        const file = new File(ScenarioWavReader.toFileUri(sourcePath));
        if (!file.exists) {
            throw new ScenarioException(`Input file not found: ${sourcePath}`, 'AUDIO_FILE_MISSING');
        }
        const headerBytes = await this.readRange(file, 0, ScenarioWavReader.HEADER_MAX_BYTES);
        const header = ScenarioWavHeader.fromBytes(headerBytes);
        if (!header.isSupportedFormat()) {
            throw new ScenarioException(
                `Unsupported WAV format: ${header.sampleRateHz} Hz, ${header.nbChannels} channel(s), ` +
                    `${header.bitsPerSample}-bit. Run scripts/prepare-scenario-pack.mjs first.`,
                'UNSUPPORTED_WAV_FORMAT',
            );
        }

        return header;
    }

    /** The whole file decoded to normalized mono float samples: only the short enrollment clip takes this path. */
    public async readPcmSamples(sourcePath: string): Promise<Float32Array> {
        const header = await this.readHeader(sourcePath);
        const bytes = await new File(ScenarioWavReader.toFileUri(sourcePath)).bytes();
        const pcmBytes = bytes.subarray(header.dataOffset, header.dataOffset + header.dataSizeBytes);

        return ScenarioWavReader.toFloatSamples(pcmBytes);
    }

    private static toFloatSamples(pcmBytes: Uint8Array): Float32Array {
        const nbSamples = Math.floor(pcmBytes.byteLength / ScenarioWavHeader.BYTES_PER_SAMPLE);
        const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
        const samples = new Float32Array(nbSamples);
        for (let index = 0; index < nbSamples; index += 1) {
            samples[index] = view.getInt16(index * ScenarioWavHeader.BYTES_PER_SAMPLE, true) / ScenarioWavReader.MAX_INT16;
        }

        return samples;
    }

    private async readRange(file: File, position: number, length: number): Promise<Uint8Array> {
        const handle = file.open(FileMode.ReadOnly);
        try {
            handle.offset = position;

            return await handle.readBytes(length);
        } finally {
            handle.close();
        }
    }
}

Container.register(ScenarioWavReader, () => new ScenarioWavReader());
