import { File } from 'expo-file-system';
import { BenchMetrics } from '@/DevConsole/Benchmark/BenchMetrics';

interface WrittenFile {
    readonly uri: string;
    readonly content: string | Uint8Array;
}

jest.mock('expo-file-system', () => {
    class MockFile {
        public static readonly written: WrittenFile[] = [];
        public readonly uri: string;
        public readonly parentDirectory: { create: (options: { intermediates: boolean; idempotent: boolean }) => void };

        public constructor(uri: string) {
            this.uri = uri;
            this.parentDirectory = { create: jest.fn() };
        }

        public async write(content: string | Uint8Array): Promise<void> {
            MockFile.written.push({ uri: this.uri, content });
        }
    }

    return {
        File: MockFile,
        Paths: { document: { uri: 'file:///data/user/0/com.tiroscribe.app/files/' } },
    };
});

const writtenFiles = (): WrittenFile[] => (File as unknown as { written: WrittenFile[] }).written;

const eventsOf = (content: string | Uint8Array): Array<Record<string, unknown>> =>
    (content as string)
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as Record<string, unknown>);

describe(BenchMetrics, () => {
    beforeEach(() => {
        BenchMetrics.end();
        writtenFiles().length = 0;
    });

    it('writes one JSONL event per measurement with the run identity and labels', async () => {
        BenchMetrics.begin('free-decode-x4-20261118T1300', '/data/files/bench/run/metrics.jsonl');
        BenchMetrics.add('window_encode_ms', 9280, 'ms', { window: 1 });
        BenchMetrics.add('window_encode_ms', 8855, 'ms', { window: 2 });
        BenchMetrics.add('run_rtf', 1.116, 'ratio', {});

        const summary = await BenchMetrics.flush();
        BenchMetrics.end();

        expect(summary).toContain('3 events');
        expect(writtenFiles()).toHaveLength(1);
        expect(writtenFiles()[0].uri).toBe('file:///data/files/bench/run/metrics.jsonl');
        const events = eventsOf(writtenFiles()[0].content);
        expect(events[0]).toEqual({
            run_id: 'free-decode-x4-20261118T1300',
            metric: 'window_encode_ms',
            value: 9280,
            unit: 'ms',
            labels: { window: 1 },
        });
        expect(events[2].labels).toEqual({});
    });

    it('flushes an empty file when begun without events, and refuses add before begin', async () => {
        BenchMetrics.begin('run-id', '/data/files/bench/empty/metrics.jsonl');

        const summary = await BenchMetrics.flush();
        BenchMetrics.end();

        expect(summary).toContain('0 events');
        expect(writtenFiles()).toHaveLength(1);
        expect(writtenFiles()[0].content).toBe('');
        expect(() => BenchMetrics.add('window_encode_ms', 1, 'ms', {})).toThrow('call begin() before add()');
        await expect(BenchMetrics.flush()).rejects.toThrow('begin() was never called');
    });
});
