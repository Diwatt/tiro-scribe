/**
 * LiveVadPass tests - the vad pass running during the capture.
 *
 * Z - Zero: no prepared pass, no cursor, no phrase
 * O - One: a clean capture persists its phrases and lands the cursor on the covered audio
 * M - Many: lots, gaps and idle pulls interleave without any duplicated phrase
 * B - Boundaries: the cursor never passes the first gap
 * E - Exceptions: an unavailable model falls back silently, the recording is untouched
 */

import { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { LiveVadPass } from '../../../src/Pipeline/Live/LiveVadPass';
import { ModelCache } from '../../../src/Pipeline/ModelLoading/ModelCache';
import { ReservedModels } from '../../../src/Pipeline/ModelLoading/Value/ReservedModels';
import type { LivePcmStreamReader, LivePcmChunk } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';

const WINDOW_SAMPLES = 512;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const ENCOUNTER_ID = 'encounter-1';

const makeLot = (nbFrames: number, amplitude: number): Uint8Array => {
    const samples = new Int16Array(nbFrames * WINDOW_SAMPLES);
    samples.fill(amplitude);

    return new Uint8Array(samples.buffer);
};

const awaitEventLoopTurn = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
    });
};

class FakeReader {
    public readonly close = jest.fn().mockResolvedValue(undefined);
    private readonly queue: (() => Promise<LivePcmChunk>)[] = [];

    public enqueue(chunk: LivePcmChunk): void {
        this.queue.push(async () => chunk);
    }

    public async readNext(): Promise<LivePcmChunk> {
        const next = this.queue.shift();

        return next === undefined ? { kind: 'idle' } : next();
    }
}

const makeVad = (): { getConfig: () => { windowSamples: number; sampleRateHz: number }; reset: jest.Mock; run: jest.Mock } => ({
    getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: 16000 }),
    reset: jest.fn(),
    run: jest.fn(async () => 0),
});

const makeEncounter = (): Encounter =>
    ({
        getUuid: () => ENCOUNTER_ID,
        getLiveVadCoveredMs: () => 0,
    }) as unknown as Encounter;

const makePass = (probabilities: number[], vadOverride?: { run: jest.Mock }) => {
    const vad = makeVad();
    vad.run.mockImplementation(async () => (probabilities.length > 0 ? (probabilities.shift() as number) : SILENT_PROBABILITY));
    if (vadOverride !== undefined) {
        vad.run = vadOverride.run;
    }
    const reader = new FakeReader();
    const modelCache = {
        load: jest.fn().mockResolvedValue(undefined),
        reserve: jest.fn((_owner: string) => ReservedModels.create(new Map([[Vad.CAPABILITY, vad]]))),
        releaseReservations: jest.fn(),
    };
    const spokenPhraseRepository = { replacePhrasesStartingBetween: jest.fn().mockResolvedValue(undefined) };
    const encounterRepository = { updateLiveVadCoveredMsById: jest.fn().mockResolvedValue(undefined) };
    const clock = {
        now: () => 0,
        sleep: jest.fn((durationMs: number) => new Promise<void>((resolve) => {
            setTimeout(resolve, durationMs);
        })),
    };
    const logger = { debug: jest.fn(), info: jest.fn(), error: jest.fn() };

    const pass = new LiveVadPass(
        modelCache as unknown as ModelCache,
        new PcmSampleConverter(),
        AudioCutterPolicy.createForAsr(30000),
        spokenPhraseRepository as never,
        encounterRepository as never,
        clock,
        logger as unknown as AppLogger,
    );

    return { pass, reader, modelCache, spokenPhraseRepository, encounterRepository, clock, logger };
};

describe('LiveVadPass', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should fall back silently when the vad model cannot load, the recording untouched', async () => {
        const { pass, reader, modelCache, spokenPhraseRepository, encounterRepository } = makePass([]);
        modelCache.load.mockRejectedValue(new Error('model unavailable'));
        const openSpy = jest.spyOn(SecureRecorder, 'openLivePcmStream').mockResolvedValue(reader as unknown as LivePcmStreamReader);

        await pass.startFor(makeEncounter());
        await pass.finish();

        expect(pass.isLivePassRunning()).toBe(false);
        expect(openSpy).not.toHaveBeenCalled();
        expect(spokenPhraseRepository.replacePhrasesStartingBetween).not.toHaveBeenCalled();
        expect(encounterRepository.updateLiveVadCoveredMsById).not.toHaveBeenCalled();
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(LiveVadPass.RESERVATION_OWNER);
    });

    it('should persist the phrases it closes and land the cursor on the covered audio of a clean capture', async () => {
        const probabilities = [
            ...new Array(20).fill(SILENT_PROBABILITY),
            ...new Array(100).fill(VOICED_PROBABILITY),
            ...new Array(3).fill(SILENT_PROBABILITY),
        ];
        const { pass, reader, modelCache, spokenPhraseRepository, encounterRepository } = makePass(probabilities);
        reader.enqueue({ kind: 'samples', startSample: 0, data: makeLot(123, 1000) });
        reader.enqueue({ kind: 'ended' });
        const openSpy = jest.spyOn(SecureRecorder, 'openLivePcmStream').mockResolvedValue(reader as unknown as LivePcmStreamReader);

        await pass.startFor(makeEncounter());
        await pass.finish();

        expect(openSpy).toHaveBeenCalledTimes(1);
        expect(modelCache.reserve).toHaveBeenCalledWith(LiveVadPass.RESERVATION_OWNER, [Vad.CAPABILITY]);
        expect(spokenPhraseRepository.replacePhrasesStartingBetween).toHaveBeenCalledTimes(1);
        const persisted = spokenPhraseRepository.replacePhrasesStartingBetween.mock.calls[0];
        expect(persisted[0]).toBe(ENCOUNTER_ID);
        expect(persisted[1]).toBe(14 * 32);
        expect(persisted[2]).toBe(123 * 32);
        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenCalledWith(ENCOUNTER_ID, 123 * 32);
        expect(reader.close).toHaveBeenCalledTimes(1);
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(LiveVadPass.RESERVATION_OWNER);
    });

    it('should freeze the cursor at the first gap while still cutting what follows', async () => {
        const { pass, reader, encounterRepository } = makePass(new Array(20).fill(SILENT_PROBABILITY));
        reader.enqueue({ kind: 'samples', startSample: 0, data: makeLot(10, 0) });
        reader.enqueue({ kind: 'gap', startSample: 10 * WINDOW_SAMPLES, nbSamples: 1000 });
        reader.enqueue({ kind: 'samples', startSample: 10 * WINDOW_SAMPLES + 1000, data: makeLot(10, 0) });
        reader.enqueue({ kind: 'ended' });
        jest.spyOn(SecureRecorder, 'openLivePcmStream').mockResolvedValue(reader as unknown as LivePcmStreamReader);

        await pass.startFor(makeEncounter());
        await pass.finish();

        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenCalledWith(ENCOUNTER_ID, 10 * 32);
        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenCalledTimes(1);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should exit the loop on its own when the absorber ends, before any finish', async () => {
        const { pass, reader } = makePass([]);
        reader.enqueue({ kind: 'ended' });
        jest.spyOn(SecureRecorder, 'openLivePcmStream').mockResolvedValue(reader as unknown as LivePcmStreamReader);

        await pass.startFor(makeEncounter());
        await awaitEventLoopTurn();

        expect(pass.isLivePassRunning()).toBe(false);
        expect(reader.close).not.toHaveBeenCalled();
    });

    it('should flush the open phrase at finish when the capture cut it mid-phrase', async () => {
        const { pass, reader, spokenPhraseRepository, encounterRepository } = makePass(new Array(100).fill(VOICED_PROBABILITY));
        reader.enqueue({ kind: 'samples', startSample: 0, data: makeLot(100, 1000) });
        reader.enqueue({ kind: 'idle' });
        reader.enqueue({ kind: 'ended' });
        jest.spyOn(SecureRecorder, 'openLivePcmStream').mockResolvedValue(reader as unknown as LivePcmStreamReader);

        await pass.startFor(makeEncounter());
        await pass.finish();

        expect(spokenPhraseRepository.replacePhrasesStartingBetween).toHaveBeenCalledTimes(1);
        const persisted = spokenPhraseRepository.replacePhrasesStartingBetween.mock.calls[0];
        expect(persisted[1]).toBe(0);
        expect(persisted[2]).toBe(100 * 32);
        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenLastCalledWith(ENCOUNTER_ID, 100 * 32);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });
});
