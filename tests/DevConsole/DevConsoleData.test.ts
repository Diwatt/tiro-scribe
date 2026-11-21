import { AudioEncryptionResult } from '@/DevConsole/Data/AudioEncryptionResult';
import { FileStat } from '@/DevConsole/Data/FileStat';
import { ScannedAudioFile } from '@/DevConsole/Data/ScannedAudioFile';
import { SeededEncounter } from '@/DevConsole/Data/SeededEncounter';
import { TimeRange } from '@/DevConsole/Data/TimeRange';
import { TimingStats } from '@/DevConsole/Data/TimingStats';
import { AudioIngestException } from '@/DevConsole/Exception/AudioIngestException';
import { WavHeader } from '@/DevConsole/Ingest/WavHeader';

interface WavHeaderFields {
    readonly audioFormat: number;
    readonly nbChannels: number;
    readonly sampleRateHz: number;
    readonly bitsPerSample: number;
}

const DEFAULT_WAV_HEADER_FIELDS: WavHeaderFields = {
    audioFormat: 1,
    nbChannels: 1,
    sampleRateHz: 16_000,
    bitsPerSample: 16,
};

/** RIFF header, a `fmt ` chunk, an optional odd-sized `LIST` chunk, then an empty `data` chunk. */
const buildWavHeaderBytes = (fields: Partial<WavHeaderFields> = {}, oddListChunkSize = 0): Uint8Array => {
    const header = { ...DEFAULT_WAV_HEADER_FIELDS, ...fields };
    const listChunkBytes = oddListChunkSize > 0 ? 8 + oddListChunkSize + 1 : 0;
    const bytes = new Uint8Array(44 + listChunkBytes + 16);
    const view = new DataView(bytes.buffer);
    const writeAscii = (offset: number, text: string): void => {
        for (let index = 0; index < text.length; index++) {
            view.setUint8(offset + index, text.charCodeAt(index));
        }
    };

    writeAscii(0, 'RIFF');
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, header.audioFormat, true);
    view.setUint16(22, header.nbChannels, true);
    view.setUint32(24, header.sampleRateHz, true);
    view.setUint16(34, header.bitsPerSample, true);
    let offset = 36;
    if (oddListChunkSize > 0) {
        writeAscii(offset, 'LIST');
        view.setUint32(offset + 4, oddListChunkSize, true);
        offset += listChunkBytes;
    }
    writeAscii(offset, 'data');
    view.setUint32(offset + 4, 0, true);

    return bytes;
};

describe('ScannedAudioFile', () => {
    it('is encrypted when it has an encrypted copy', () => {
        expect(new ScannedAudioFile('a.wav', '/a.wav', 1, '/a.dat', 1_000).isEncrypted()).toBe(true);
    });

    it('is not encrypted without an encrypted copy', () => {
        expect(new ScannedAudioFile('a.wav', '/a.wav', 1, null, null).isEncrypted()).toBe(false);
    });

    it('returns a copy carrying the encrypted path and duration', () => {
        const file = new ScannedAudioFile('a.wav', '/a.wav', 12, null, null);

        const encrypted = file.withEncryptedCopy('/a.dat', 2_000);

        expect(encrypted).toEqual(new ScannedAudioFile('a.wav', '/a.wav', 12, '/a.dat', 2_000));
        expect(file.isEncrypted()).toBe(false);
    });
});

describe('AudioEncryptionResult', () => {
    it('summarizes both sizes and the rounded duration in seconds', () => {
        const result = new AudioEncryptionResult(new FileStat('/a.wav', 32_044), new FileStat('/a.dat', 32_100), 1_400);

        expect(result.getSummary()).toBe('32044 bytes → 32100 bytes (1s)');
    });
});

describe('SeededEncounter', () => {
    it('summarizes the three seeded uuids', () => {
        const seededEncounter = new SeededEncounter(
            { getUuid: () => 'encounter-1' } as never,
            { getUuid: () => 'patient-1' } as never,
            { getUuid: () => 'queue-item-1' } as never,
        );

        expect(seededEncounter.getSummary()).toBe('encounter=encounter-1 patient=patient-1 queueItem=queue-item-1');
    });
});

describe('TimeRange', () => {
    it('is valid when it starts at or after zero and ends after its start', () => {
        expect(new TimeRange(0, 1).isValid()).toBe(true);
    });

    it('is invalid when it starts before zero', () => {
        expect(new TimeRange(-1, 1_000).isValid()).toBe(false);
    });

    it('is invalid when it does not end after its start', () => {
        expect(new TimeRange(1_000, 1_000).isValid()).toBe(false);
    });

    it('is invalid when a bound is not a number', () => {
        expect(new TimeRange(Number.NaN, 1_000).isValid()).toBe(false);
    });
});

describe('TimingStats.getSummary', () => {
    it('formats median/p90 with one decimal and the sample count', () => {
        expect(TimingStats.fromDurations([10, 20, 30]).getSummary()).toBe('20.0/30.0 (3)');
    });
});

describe('WavHeader', () => {
    it('reads the fmt fields and the data offset', () => {
        const header = WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 2, sampleRateHz: 44_100 }));

        expect(header.nbChannels).toBe(2);
        expect(header.sampleRateHz).toBe(44_100);
        expect(header.bitsPerSample).toBe(16);
        expect(header.dataOffset).toBe(44);
        expect(header.dataSizeBytes).toBe(0);
    });

    it('skips the pad byte after an odd-sized chunk', () => {
        const header = WavHeader.fromBytes(buildWavHeaderBytes({}, 3));

        expect(header.dataOffset).toBe(44 + 8 + 3 + 1);
    });

    it('rejects bytes without a data chunk', () => {
        const bytes = buildWavHeaderBytes().subarray(0, 36);

        expect(() => WavHeader.fromBytes(bytes)).toThrow(AudioIngestException);
    });

    it('is PCM for audio format 1 only', () => {
        expect(WavHeader.fromBytes(buildWavHeaderBytes()).isPcm()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ audioFormat: 3 })).isPcm()).toBe(false);
    });

    it('supports 16-bit samples only', () => {
        expect(WavHeader.fromBytes(buildWavHeaderBytes()).hasSupportedBitDepth()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ bitsPerSample: 24 })).hasSupportedBitDepth()).toBe(false);
    });

    it('accepts mono and stereo only', () => {
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 1 })).isMonoOrStereo()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 2 })).isMonoOrStereo()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 6 })).isMonoOrStereo()).toBe(false);
    });
});
