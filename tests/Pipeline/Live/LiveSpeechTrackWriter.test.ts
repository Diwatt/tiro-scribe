/**
 * LiveSpeechTrackWriter tests - the native speech track persisted during the capture.
 *
 * Z - Zero: a device without the engine writes no row and never opens a run
 * O - One: one statement is persisted with the origin anchored on the first sample
 * M - Many: gaps inject silence, lots are batched, the tail lands at finish
 * B - Boundary: the resume cursor skips what is already stored
 * E - Exceptions: a broken engine stops its own chain, the capture is untouched
 */

import { SpeechAssetStatus, SpeechAvailability, SpeechEngine, SpeechStatement } from 'on-device-speech';
import type { OnDeviceSpeech } from 'on-device-speech';
import { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import type { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import type { Clock } from '@/Pipeline/Clock';
import type { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { TrackMode } from '../../../src/Pipeline/Collation/Value/TrackMode';
import { LiveSpeechTrackWriter } from '../../../src/Pipeline/Live/LiveSpeechTrackWriter';

const LOCALE = 'fr-FR';
const ENCOUNTER_ID = 'encounter-1';
const LOT_BYTES = (LiveSpeechTrackWriter.SAMPLE_RATE_HZ * LiveSpeechTrackWriter.CHUNK_MS * 2) / 1000;

const makeBytes = (nbBytes: number): Uint8Array => new Uint8Array(nbBytes).fill(1);

const available = (): SpeechAvailability =>
    new SpeechAvailability(true, SpeechAssetStatus.Installed, [LOCALE], [], [LOCALE]);

const unavailable = (): SpeechAvailability =>
    new SpeechAvailability(false, SpeechAssetStatus.Unsupported, [], [], [LOCALE]);

const makeEncounter = (locale: string = LOCALE): Encounter =>
    ({
        getUuid: () => ENCOUNTER_ID,
        getLanguageTag: () => locale,
    }) as unknown as Encounter;

const makeStatement = (startMs: number, endMs: number, text = 'bonjour'): SpeechStatement =>
    new SpeechStatement(text, startMs, endMs, []);

type SpeechDouble = {
    getAvailability: jest.Mock;
    onStatement: jest.Mock;
    startStream: jest.Mock;
    pushPcm: jest.Mock;
    pushSilenceSamples: jest.Mock;
    finishStream: jest.Mock;
};

type RepositoryDouble = {
    findLastEndMs: jest.Mock;
    persistMany: jest.Mock;
};

type Options = {
    os?: string;
    osVersion?: number;
    availability?: (engine: SpeechEngine) => SpeechAvailability;
    lastEndMs?: number;
};

type Harness = {
    writer: LiveSpeechTrackWriter;
    speech: SpeechDouble;
    repository: RepositoryDouble;
    emit: (statement: SpeechStatement) => void;
};

const makeWriter = (options: Options = {}): Harness => {
    let listener: ((statement: SpeechStatement) => void) | null = null;
    const availability = options.availability ?? (() => available());
    const speech: SpeechDouble = {
        getAvailability: jest.fn(async (_locale: string, engine: SpeechEngine) => availability(engine)),
        onStatement: jest.fn(async (registered: (statement: SpeechStatement) => void) => {
            listener = registered;

            return { remove: jest.fn() };
        }),
        startStream: jest.fn(async () => {}),
        pushPcm: jest.fn(async () => {}),
        pushSilenceSamples: jest.fn(async () => {}),
        finishStream: jest.fn(async () => {}),
    };
    const repository: RepositoryDouble = {
        findLastEndMs: jest.fn(async () => options.lastEndMs ?? 0),
        persistMany: jest.fn(async () => {}),
    };
    const clock: Clock = { now: () => 0, sleep: jest.fn(async () => {}) };
    const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const writer = new LiveSpeechTrackWriter(
        speech as unknown as OnDeviceSpeech,
        repository as unknown as SpeechTrackStatementRepository,
        clock,
        logger,
        options.os ?? 'ios',
        options.osVersion ?? 0,
    );

    return { writer, speech, repository, emit: (statement) => listener?.(statement) };
};

describe('LiveSpeechTrackWriter', () => {
    it('should pick the complete track mode on iOS when the speech engine is available', async () => {
        const { writer, speech, repository, emit } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        expect(speech.getAvailability).toHaveBeenCalledWith(LOCALE, SpeechEngine.SpeechTranscriber);
        expect(speech.startStream).toHaveBeenCalledTimes(1);

        emit(makeStatement(0, 500));
        await writer.finish();

        const persisted = repository.persistMany.mock.calls[0][0] as SpeechTrackStatement[];
        expect(persisted[0].getMode()).toBe(TrackMode.Complete);
        expect(persisted[0].getEncounterId()).toBe(ENCOUNTER_ID);
        expect(persisted[0].getSourceId()).toBe(LiveSpeechTrackWriter.SOURCE_ID);
    });

    it('should stay a silent no-op on iOS when only the dictation engine exists', async () => {
        const { writer, speech, repository } = makeWriter({
            os: 'ios',
            availability: (engine) => (engine === SpeechEngine.SpeechTranscriber ? unavailable() : available()),
        });

        await writer.prepare();
        await writer.startFor(makeEncounter());
        await writer.finish();

        expect(speech.getAvailability).toHaveBeenCalledWith(LOCALE, SpeechEngine.SpeechTranscriber);
        expect(speech.startStream).not.toHaveBeenCalled();
        expect(repository.persistMany).not.toHaveBeenCalled();
    });

    it('should pick the partial track mode on Android 34+ when the pack is installed', async () => {
        const { writer, repository, emit } = makeWriter({ os: 'android', osVersion: 34 });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        emit(makeStatement(0, 500));
        await writer.finish();

        const persisted = repository.persistMany.mock.calls[0][0] as SpeechTrackStatement[];
        expect(persisted[0].getMode()).toBe(TrackMode.Partial);
    });

    it('should pass a region-qualified locale to the engine when the encounter carries the short language', async () => {
        const { writer, speech, repository, emit } = makeWriter({ os: 'android', osVersion: 34 });
        await writer.prepare();
        await writer.startFor(makeEncounter('fr'));

        expect(speech.startStream).toHaveBeenCalledWith('fr-FR', expect.anything());

        emit(makeStatement(0, 500));
        await writer.finish();

        const persisted = repository.persistMany.mock.calls[0][0] as SpeechTrackStatement[];
        expect(persisted[0].getMode()).toBe(TrackMode.Partial);
    });

    it('should stay a silent no-op below Android 34 even with the pack installed', async () => {
        const { writer, speech, repository } = makeWriter({ os: 'android', osVersion: 33 });
        await writer.prepare();
        await writer.startFor(makeEncounter());
        await writer.finish();

        expect(speech.startStream).not.toHaveBeenCalled();
        expect(repository.persistMany).not.toHaveBeenCalled();
    });

    it('should stay a silent no-op on Android when the language pack is missing', async () => {
        const { writer, speech, repository } = makeWriter({
            os: 'android',
            osVersion: 34,
            availability: () => unavailable(),
        });
        await writer.prepare();
        await writer.startFor(makeEncounter());
        await writer.finish();

        expect(speech.startStream).not.toHaveBeenCalled();
        expect(repository.persistMany).not.toHaveBeenCalled();
    });

    it('should ignore the lots it receives before the capture starts', async () => {
        const { writer, speech } = makeWriter({ os: 'ios' });
        await writer.prepare();

        writer.accept({ kind: 'samples', startSample: 0, data: makeBytes(LOT_BYTES) });
        await writer.finish();

        expect(speech.getAvailability).not.toHaveBeenCalled();
        expect(speech.pushPcm).not.toHaveBeenCalled();
    });

    it('should inject silence for a capture gap so the engine clock keeps the session timeline', async () => {
        const { writer, speech } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'gap', startSample: 16_000, nbSamples: 16_000 });
        await writer.finish();

        expect(speech.pushSilenceSamples).toHaveBeenCalledWith(16_000);
    });

    it('should not inject silence for a gap that carries no sample', async () => {
        const { writer, speech } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'gap', startSample: 16_000, nbSamples: 0 });
        await writer.finish();

        expect(speech.pushSilenceSamples).not.toHaveBeenCalled();
    });

    it('should anchor originMs on the first sample and keep it when later lots arrive', async () => {
        const { writer, repository, emit } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'samples', startSample: 16_000, data: makeBytes(10) });
        writer.accept({ kind: 'samples', startSample: 24_000, data: makeBytes(10) });
        emit(makeStatement(500, 1000));
        await writer.finish();

        const persisted = repository.persistMany.mock.calls[0][0] as SpeechTrackStatement[];
        expect(persisted[0].getOriginMs()).toBe(1000);
    });

    it('should keep a zero origin anchored when the capture starts on the first sample', async () => {
        const { writer, repository, emit } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'samples', startSample: 0, data: makeBytes(10) });
        writer.accept({ kind: 'samples', startSample: 8000, data: makeBytes(10) });
        emit(makeStatement(0, 500));
        await writer.finish();

        const persisted = repository.persistMany.mock.calls[0][0] as SpeechTrackStatement[];
        expect(persisted[0].getOriginMs()).toBe(0);
    });

    it('should push a complete 250 ms lot once the batch is full', async () => {
        const { writer, speech } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'samples', startSample: 0, data: makeBytes(LOT_BYTES / 2) });
        expect(speech.pushPcm).not.toHaveBeenCalled();
        writer.accept({ kind: 'samples', startSample: LOT_BYTES / 2, data: makeBytes(LOT_BYTES / 2) });
        await writer.finish();

        expect(speech.pushPcm).toHaveBeenCalledTimes(1);
        expect((speech.pushPcm.mock.calls[0][0] as Uint8Array).byteLength).toBe(LOT_BYTES);
    });

    it('should flush the remaining sub-lot PCM before ending the engine run', async () => {
        const { writer, speech } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'samples', startSample: 0, data: makeBytes(1600) });
        await writer.finish();

        expect(speech.pushPcm).toHaveBeenCalledTimes(1);
        expect((speech.pushPcm.mock.calls[0][0] as Uint8Array).byteLength).toBe(1600);
        expect(speech.finishStream).toHaveBeenCalledTimes(1);
    });

    it('should bound the wait on the engine end so a stop never hangs', async () => {
        const { writer, speech } = makeWriter({ os: 'ios' });
        speech.finishStream.mockImplementation(() => new Promise<void>(() => {}));
        await writer.prepare();
        await writer.startFor(makeEncounter());

        await expect(writer.finish()).resolves.toBeUndefined();
        expect(speech.finishStream).toHaveBeenCalledTimes(1);
    });

    it('should persist each finalized statement as it arrives', async () => {
        const { writer, repository, emit } = makeWriter({ os: 'ios' });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        emit(makeStatement(0, 500, 'un'));
        emit(makeStatement(500, 900, 'deux'));
        await writer.finish();

        expect(repository.persistMany).toHaveBeenCalledTimes(2);
    });

    it('should skip the statements already stored up to the resume cursor', async () => {
        const { writer, repository, emit } = makeWriter({ os: 'ios', lastEndMs: 1000 });
        await writer.prepare();
        await writer.startFor(makeEncounter());

        emit(makeStatement(400, 900));
        emit(makeStatement(1000, 1500));
        await writer.finish();

        expect(repository.findLastEndMs).toHaveBeenCalledWith(ENCOUNTER_ID, LiveSpeechTrackWriter.SOURCE_ID);
        expect(repository.persistMany).toHaveBeenCalledTimes(1);
    });

    it('should keep persisting statements when the engine write fails', async () => {
        const { writer, repository, speech, emit } = makeWriter({ os: 'ios' });
        speech.pushPcm.mockRejectedValue(new Error('pipe closed'));
        await writer.prepare();
        await writer.startFor(makeEncounter());

        writer.accept({ kind: 'samples', startSample: 0, data: makeBytes(LOT_BYTES) });
        emit(makeStatement(0, 500));
        await writer.finish();

        expect(repository.persistMany).toHaveBeenCalledTimes(1);
    });
});
