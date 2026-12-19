import { File, Paths } from 'expo-file-system';
import { SafeJsonlFileTransport } from '@/Core/SafeJsonlFileTransport';

const logProps = (msg: string) => ({
    msg,
    rawMsg: msg,
    level: { severity: 1, text: 'info' },
});

const uniqueFile = (label: string): File => {
    const file = new File(Paths.cache, `safe-jsonl-${label}-${Date.now()}-${Math.random().toString(36).slice(2)}.jsonl`);
    if (file.exists) {
        file.delete();
    }

    return file;
};

describe('SafeJsonlFileTransport', () => {
    it('awaits writeBytes before closing the handle, positioned at the end of the file', async () => {
        const events: string[] = [];
        let resolveWrite: () => void = () => undefined;
        const handle = {
            size: 42,
            offset: 0,
            writeBytes: jest.fn((bytes: Uint8Array) => {
                events.push(`writeBytes:${new TextDecoder().decode(bytes)}`);

                return new Promise<void>((resolve) => {
                    resolveWrite = resolve;
                });
            }),
            close: jest.fn(() => {
                events.push('close');
            }),
        };
        const file = {
            exists: true,
            create: jest.fn(),
            open: jest.fn(() => {
                events.push('open');

                return handle;
            }),
        } as unknown as File;
        const transport = new SafeJsonlFileTransport(file);

        transport.write(logProps('{"type":"boot"}'));
        await Promise.resolve();
        await Promise.resolve();

        expect(events).toEqual(['open', 'writeBytes:{"type":"boot"}\n']);
        expect(handle.offset).toBe(42);
        expect(handle.close).not.toHaveBeenCalled();

        resolveWrite();
        await transport.flush();

        expect(events).toEqual(['open', 'writeBytes:{"type":"boot"}\n', 'close']);
        expect(handle.close).toHaveBeenCalledTimes(1);
        expect(file.create).not.toHaveBeenCalled();
    });

    it('serializes concurrent lines in order and appends to the existing content', async () => {
        const file = uniqueFile('append');
        file.create({ intermediates: true });
        file.writeSync('{"i":"existing"}\n');
        const transport = new SafeJsonlFileTransport(file);

        for (const index of [0, 1, 2, 3]) {
            transport.write(logProps(`{"i":${index}}`));
        }
        await transport.flush();

        const lines = (await file.text()).trim().split('\n');
        expect(lines).toEqual(['{"i":"existing"}', '{"i":0}', '{"i":1}', '{"i":2}', '{"i":3}']);
        file.delete();
    });

    it('closes on a rejected write, swallows the rejection and writes the next line', async () => {
        const events: string[] = [];
        let nbOpens = 0;
        const handles: Array<{ close: jest.Mock }> = [];
        const file = {
            exists: true,
            create: jest.fn(),
            open: jest.fn(() => {
                nbOpens += 1;
                const attempt = nbOpens;
                const handle = {
                    size: 0,
                    offset: 0,
                    writeBytes: jest.fn(async () => {
                        events.push(`write${attempt}:start`);
                        if (attempt === 1) {
                            throw new Error('disk full');
                        }
                        events.push(`write${attempt}:done`);
                    }),
                    close: jest.fn(() => {
                        events.push(`close${attempt}`);
                    }),
                };
                handles.push(handle);

                return handle;
            }),
        } as unknown as File;
        const transport = new SafeJsonlFileTransport(file);
        const unhandled = jest.fn();
        process.on('unhandledRejection', unhandled);
        try {
            transport.write(logProps('first'));
            transport.write(logProps('second'));
            await transport.flush();
            await new Promise((resolve) => setTimeout(resolve, 0));
        } finally {
            process.off('unhandledRejection', unhandled);
        }

        expect(events).toEqual(['write1:start', 'close1', 'write2:start', 'write2:done', 'close2']);
        expect(handles[0]?.close).toHaveBeenCalledTimes(1);
        expect(unhandled).not.toHaveBeenCalled();
    });

    it('recreates the file when it vanished between two lines', async () => {
        const file = uniqueFile('recreate');
        const transport = new SafeJsonlFileTransport(file);

        transport.write(logProps('{"line":1}'));
        await transport.flush();
        expect((await file.text()).trim()).toBe('{"line":1}');

        file.delete();
        transport.write(logProps('{"line":2}'));
        await transport.flush();

        expect(file.exists).toBe(true);
        expect((await file.text()).trim()).toBe('{"line":2}');
        file.delete();
    });
});
