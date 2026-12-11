/**
 * LivePcmPump tests - the single owner of the live capture stream.
 *
 * O - One: every capture lot reaches the cutter
 * M - Many: a failing lot never stops the pull
 * B - Boundaries: an unavailable stream leaves the capture untouched, idle signals feed nobody
 * E - Exceptions: a failing cutter never stops the pull, finish closes the stream even when it never ends
 */

import { SecureRecorder } from 'secure-recorder';
import type { LivePcmChunk, LivePcmStreamReader } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import type { Clock } from '@/Pipeline/Clock';
import { LivePcmPump } from '../../../src/Pipeline/Live/LivePcmPump';
import type { LivePhraseCutter } from '../../../src/Pipeline/Live/LivePhraseCutter';

jest.mock('secure-recorder', () => ({
    SecureRecorder: { openLivePcmStream: jest.fn() },
}));

const ENCOUNTER_ID = 'encounter-1';

const makeEncounter = (): Encounter => ({ getUuid: () => ENCOUNTER_ID }) as unknown as Encounter;

const makeCutter = () => ({
    prepare: jest.fn(async (): Promise<void> => {}),
    startFor: jest.fn(async (): Promise<void> => {}),
    consume: jest.fn(async (): Promise<void> => {}),
    finish: jest.fn(async (): Promise<void> => {}),
});

const makeClock = (autoResolve = false): Clock => ({
    now: () => 0,
    sleep: jest.fn(() => (autoResolve ? Promise.resolve() : new Promise<void>(() => {}))),
});

const makeStream = (chunks: LivePcmChunk[]) => {
    let index = 0;
    let resolveEnded: () => void = () => {};
    const ended = new Promise<void>((resolve) => {
        resolveEnded = resolve;
    });
    const reader = {
        readNext: jest.fn(async (): Promise<LivePcmChunk> => {
            const chunk = chunks[index] ?? { kind: 'ended' };
            index += 1;
            if (chunk.kind === 'ended') {
                resolveEnded();
            }

            return chunk;
        }),
        close: jest.fn(async (): Promise<void> => {}),
    };

    return { reader, ended };
};

const makePump = (cutter: ReturnType<typeof makeCutter>, clock: Clock = makeClock()): LivePcmPump =>
    new LivePcmPump(
        () => cutter as unknown as LivePhraseCutter,
        clock,
        { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger,
    );

type CutterDouble = ReturnType<typeof makeCutter>;

const attachStream = (reader: unknown): void => {
    (SecureRecorder.openLivePcmStream as jest.Mock).mockResolvedValue(reader as LivePcmStreamReader);
};

describe('LivePcmPump', () => {
    it('should feed the cutter for every lot', async () => {
        const cutter: CutterDouble = makeCutter();
        const { reader, ended } = makeStream([
            { kind: 'samples', startSample: 0, data: new Uint8Array(8) },
            { kind: 'samples', startSample: 1600, data: new Uint8Array(8) },
            { kind: 'ended' },
        ]);
        attachStream(reader);

        const pump = makePump(cutter);
        await pump.prepare();
        await pump.startFor(makeEncounter());
        await ended;
        await pump.finish();

        expect(cutter.consume).toHaveBeenCalledTimes(2);
    });

    it('should keep pulling when the cutter fails', async () => {
        const cutter: CutterDouble = makeCutter();
        cutter.consume.mockRejectedValue(new Error('vad down'));
        const { reader, ended } = makeStream([
            { kind: 'samples', startSample: 0, data: new Uint8Array(8) },
            { kind: 'samples', startSample: 1600, data: new Uint8Array(8) },
            { kind: 'ended' },
        ]);
        attachStream(reader);

        const pump = makePump(cutter);
        await pump.prepare();
        await pump.startFor(makeEncounter());
        await ended;
        await pump.finish();

        expect(cutter.consume).toHaveBeenCalledTimes(2);
    });

    it('should skip the idle signals without feeding the cutter', async () => {
        const cutter: CutterDouble = makeCutter();
        const { reader, ended } = makeStream([
            { kind: 'idle' },
            { kind: 'samples', startSample: 0, data: new Uint8Array(8) },
            { kind: 'ended' },
        ]);
        attachStream(reader);

        const pump = makePump(cutter, makeClock(true));
        await pump.prepare();
        await pump.startFor(makeEncounter());
        await ended;
        await pump.finish();

        expect(cutter.consume).toHaveBeenCalledTimes(1);
    });

    it('should leave the capture untouched when the live stream cannot open', async () => {
        const cutter: CutterDouble = makeCutter();
        (SecureRecorder.openLivePcmStream as jest.Mock).mockRejectedValue(new Error('no stream'));

        const pump = makePump(cutter);
        await pump.prepare();
        await pump.startFor(makeEncounter());
        await pump.finish();

        expect(cutter.startFor).not.toHaveBeenCalled();
    });

    it('should close the stream and let the cutter flush at finish', async () => {
        const cutter: CutterDouble = makeCutter();
        const { reader, ended } = makeStream([{ kind: 'ended' }]);
        attachStream(reader);

        const pump = makePump(cutter);
        await pump.prepare();
        await pump.startFor(makeEncounter());
        await ended;
        await pump.finish();

        expect(cutter.finish).toHaveBeenCalledTimes(1);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should bound the drain so a stop never hangs on a silent stream', async () => {
        const cutter: CutterDouble = makeCutter();
        const reader = {
            readNext: jest.fn(() => new Promise<LivePcmChunk>(() => {})),
            close: jest.fn(async (): Promise<void> => {}),
        };
        attachStream(reader);

        const pump = makePump(cutter, makeClock(true));
        await pump.prepare();
        await pump.startFor(makeEncounter());

        await expect(pump.finish()).resolves.toBeUndefined();
        expect(reader.close).toHaveBeenCalledTimes(1);
    });
});
