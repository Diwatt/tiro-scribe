import { File } from 'expo-file-system';
import { BenchMetricsWriter } from '@/DevConsole/Benchmark/BenchMetricsWriter';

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

const linesOf = (content: string | Uint8Array): Array<Record<string, unknown>> =>
    (content as string)
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as Record<string, unknown>);

describe(BenchMetricsWriter, () => {
    beforeEach(() => {
        writtenFiles().length = 0;
    });

    it('writes one JSONL line per recorded metric with the run identity and labels', async () => {
        const writer = new BenchMetricsWriter('free-decode-x4-20261118T1300', '/data/files/bench/run/metrics.jsonl');
        writer.record('window_encode_ms', 9280, 'ms', { segment: 1 });
        writer.record('window_encode_ms', 8855, 'ms', { segment: 2 });
        writer.record('run_rtf', 1.116, 'ratio', {});

        const summary = await writer.flush();

        expect(summary).toContain('3 metrics');
        expect(writtenFiles()).toHaveLength(1);
        expect(writtenFiles()[0].uri).toBe('file:///data/files/bench/run/metrics.jsonl');
        const lines = linesOf(writtenFiles()[0].content);
        expect(lines[0]).toEqual({
            run_id: 'free-decode-x4-20261118T1300',
            metric: 'window_encode_ms',
            value: 9280,
            unit: 'ms',
            labels: { segment: 1 },
        });
        expect(lines[2].labels).toEqual({});
    });

    it('writes an empty file when nothing was recorded', async () => {
        const writer = new BenchMetricsWriter('run-id', '/data/files/bench/empty/metrics.jsonl');

        const summary = await writer.flush();

        expect(summary).toContain('0 metrics');
        expect(writtenFiles()).toHaveLength(1);
        expect(writtenFiles()[0].content).toBe('');
    });
});
