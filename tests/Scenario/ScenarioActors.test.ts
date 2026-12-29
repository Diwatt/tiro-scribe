jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: { fs: { dirs: { SDCardDir: '' } } },
}));

jest.mock('secure-recorder', () => ({
    SecureRecorder: { encryptFile: jest.fn() },
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { EmbeddingModel, type ModelConfigResolver } from '@/InferenceModel';
import { ReferenceDistance, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import type { VoiceCalibrator } from '@/InferenceModel/SpeakerRecognition';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { Therapist } from '@/Entity/Therapist';
import type { TherapistRepository } from '@/Repository';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { ScenarioAudioEncryptor } from '@/Scenario/ScenarioAudioEncryptor';
import { ScenarioEmbeddingPreparer } from '@/Scenario/ScenarioEmbeddingPreparer';
import { ScenarioTherapistEnroller } from '@/Scenario/ScenarioTherapistEnroller';
import type { ScenarioPackLocation } from '@/Scenario/ScenarioPackLocation';
import type { ScenarioWavReader } from '@/Scenario/ScenarioWavReader';
import { ScenarioWavHeader } from '@/Scenario/Value/ScenarioWavHeader';

const makeWavBytes = (nbDataBytes: number): Uint8Array => {
    const bytes = new Uint8Array(44 + nbDataBytes);
    const view = new DataView(bytes.buffer);
    const writeChunkId = (offset: number, id: string): void => {
        for (let index = 0; index < 4; index += 1) {
            bytes[offset + index] = id.charCodeAt(index);
        }
    };
    writeChunkId(0, 'RIFF');
    view.setUint32(4, bytes.length - 8, true);
    writeChunkId(8, 'WAVE');
    writeChunkId(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 16_000, true);
    view.setUint32(28, 32_000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeChunkId(36, 'data');
    view.setUint32(40, nbDataBytes, true);

    return bytes;
};

describe('ScenarioAudioEncryptor', () => {
    const mockEncryptFile = jest.mocked(SecureRecorder.encryptFile);
    const SOURCE_PATH = '/storage/emulated/0/scenario/guest-1/s1.wav';
    const HEADER = ScenarioWavHeader.fromBytes(makeWavBytes(32_000));

    beforeEach(() => {
        jest.clearAllMocks();
        const file = new File(`file://${SOURCE_PATH}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write(makeWavBytes(32_000));
    });

    it('seals the WAV from the PCM offset into the vault format and measures its duration', async () => {
        mockEncryptFile.mockResolvedValue('/documents/encounter-abc.dat');
        const encryptor = new ScenarioAudioEncryptor({
            readHeader: jest.fn(async () => HEADER),
        } as unknown as ScenarioWavReader);

        const encrypted = await encryptor.encrypt(SOURCE_PATH, 'encounter-abc');

        expect(mockEncryptFile).toHaveBeenCalledWith(SOURCE_PATH, expect.stringMatching(/encounter-abc\.dat$/), 44);
        expect(encrypted.encryptedPath).toBe(`${Paths.document.uri.replace('file://', '')}encounter-abc.dat`);
        expect(encrypted.durationMs).toBe(1000);
    });

    it('wraps a native encryption failure in a ScenarioException', async () => {
        mockEncryptFile.mockRejectedValue(new Error('native failed'));
        const encryptor = new ScenarioAudioEncryptor({
            readHeader: jest.fn(async () => HEADER),
        } as unknown as ScenarioWavReader);

        await expect(encryptor.encrypt(SOURCE_PATH, 'encounter-abc')).rejects.toThrow(ScenarioException);
    });
});

describe('ScenarioEmbeddingPreparer', () => {
    const makePreparer = (isInstalled: boolean) => {
        const downloader = { ensureDownloaded: jest.fn(async () => undefined) };
        const resolver = { isInstalled: jest.fn(async () => isInstalled) };

        return {
            downloader,
            resolver,
            preparer: new ScenarioEmbeddingPreparer(
                downloader as unknown as Downloader,
                resolver as unknown as ModelConfigResolver,
            ),
        };
    };

    it('does nothing when the embedding model is already installed', async () => {
        const harness = makePreparer(true);

        await harness.preparer.prepare();

        expect(harness.downloader.ensureDownloaded).not.toHaveBeenCalled();
    });

    it('downloads the embedding model through the regular catalogue when missing', async () => {
        const harness = makePreparer(false);

        await harness.preparer.prepare();

        expect(harness.downloader.ensureDownloaded).toHaveBeenCalledWith(EmbeddingModel.CAPABILITY);
    });
});

describe('ScenarioTherapistEnroller', () => {
    const makeEnroller = (options: {
        therapist: {
            getBiocode: () => number[];
            getBiocodeModelVersion: () => string;
            setBiocode: jest.Mock;
            setBiocodeModelVersion: jest.Mock;
        } | null;
    }) => {
        const therapistRepository = {
            findCurrent: jest.fn(async () => options.therapist),
            persist: jest.fn(async () => undefined),
        };
        const wavReader = { readPcmSamples: jest.fn(async () => new Float32Array([0.1, 0.2])) };
        const voiceCalibrator = { generateBiocode: jest.fn(async () => ({ getVector: () => [0.3, 0.4] })) };
        const packLocation = { getFilePath: jest.fn((relative: string) => `/pack/${relative}`) };

        return {
            therapistRepository,
            wavReader,
            voiceCalibrator,
            packLocation,
            enroller: new ScenarioTherapistEnroller(
                therapistRepository as unknown as TherapistRepository,
                wavReader as unknown as ScenarioWavReader,
                voiceCalibrator as unknown as VoiceCalibrator,
                packLocation as unknown as ScenarioPackLocation,
            ),
        };
    };

    const makeTherapist = (biocode: number[], modelVersion: string) => ({
        getBiocode: () => biocode,
        getBiocodeModelVersion: () => modelVersion,
        setBiocode: jest.fn(),
        setBiocodeModelVersion: jest.fn(),
    });

    it('is not enrolled without a therapist on file', async () => {
        const harness = makeEnroller({ therapist: null });

        await expect(harness.enroller.isEnrolled()).resolves.toBe(false);
    });

    it('is not enrolled when the therapist has no voice reference yet', async () => {
        const harness = makeEnroller({ therapist: makeTherapist([], '') });

        await expect(harness.enroller.isEnrolled()).resolves.toBe(false);
    });

    it('is enrolled when the therapist carries a compatible biocode', async () => {
        const harness = makeEnroller({
            therapist: makeTherapist([0.1, 0.2], SpeakerModelContract.MODEL_VERSION),
        });

        await expect(harness.enroller.isEnrolled()).resolves.toBe(true);
    });

    it('enrolls the practitioner voice reference from the pack sample', async () => {
        const therapist = makeTherapist([], '');
        const harness = makeEnroller({ therapist });

        await harness.enroller.enroll('practitioner.wav');

        expect(harness.wavReader.readPcmSamples).toHaveBeenCalledWith('/pack/practitioner.wav');
        expect(harness.voiceCalibrator.generateBiocode).toHaveBeenCalledWith(expect.any(Float32Array), ReferenceDistance.Close);
        expect(therapist.setBiocode).toHaveBeenCalledWith([0.3, 0.4]);
        expect(therapist.setBiocodeModelVersion).toHaveBeenCalledWith(SpeakerModelContract.MODEL_VERSION);
        expect(harness.therapistRepository.persist).toHaveBeenCalledWith(therapist as unknown as Therapist);
    });

    it('refuses to enroll without a therapist on file', async () => {
        const harness = makeEnroller({ therapist: null });

        await expect(harness.enroller.enroll('practitioner.wav')).rejects.toThrow(ScenarioException);
        expect(harness.wavReader.readPcmSamples).not.toHaveBeenCalled();
    });
});

